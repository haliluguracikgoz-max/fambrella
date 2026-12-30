import 'dart:async';
import 'dart:math' as math;

import 'package:clock/clock.dart';
import 'package:collection/collection.dart';
import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/features/chat/ui/composer.dart';
import 'package:fambrella/features/chat/ui/hold_to_talk.dart';
import 'package:fambrella/features/chat/ui/line_view.dart';
import 'package:fambrella/features/chat/ui/message_list.dart';
import 'package:fambrella/features/chat/ui/message_sheet.dart';
import 'package:fambrella/features/chat/ui/message_words.dart';
import 'package:fambrella/features/chat/ui/talk_bar.dart';
import 'package:fambrella/features/chat/ui/talk_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// One conversation: of the family, or of two people.
class ConversationScreen extends StatelessWidget {
  const ConversationScreen({required this.id, super.key});

  final String id;

  @override
  Widget build(BuildContext context) => HoldToTalk(
    conversationId: id,
    builder: (talking) => _Page(id: id, talking: talking),
  );
}

class _Page extends ConsumerStatefulWidget {
  const _Page({required this.id, required this.talking});

  final String id;
  final HoldToTalkState talking;

  @override
  ConsumerState<_Page> createState() => _PageState();
}

class _PageState extends ConsumerState<_Page> {
  late final AppLifecycleListener _app;
  var _list = GlobalKey<MessageListState>();
  bool _isOnScreen = true;
  bool _isCurrent = true;
  Timer? _marking;

  /// What had not been read when the person came here: the first of them, and how many
  /// there were. What comes while they are watching is not announced.
  ({String id, int count})? _new;
  DateTime _cameAt = clock.now();
  bool _knowsNew = false;

  String get _id => widget.id;

  @override
  void initState() {
    super.initState();
    _app = AppLifecycleListener(
      onHide: () => _isOnScreen = false,
      onResume: () {
        if (_isOnScreen) return;
        _isOnScreen = true;
        setState(_come);
        _markRead();
      },
    );
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _isCurrent = ModalRoute.of(context)?.isCurrent ?? true;
    if (_isCurrent) _markRead();
  }

  @override
  void dispose() {
    _app.dispose();
    _marking?.cancel();
    super.dispose();
  }

  void _come() {
    _cameAt = clock.now();
    _knowsNew = false;
    _new = null;
  }

  /// What waits is known with the first answer of the server. When that takes long, what
  /// it brings counts as new words of this moment.
  void _findNew(Cached<Timeline> answer, String myId) {
    if (_knowsNew) return;
    final messages = answer.value.messages;
    final first = _new?.id ?? unreadIn(messages, myId: myId).firstOrNull?.id;
    if (first != null) {
      final count = messages
          .skipWhile((message) => message.id != first)
          .where((message) => message.fromId != myId && !message.isDeleted)
          .length;
      if (_new?.id != first) _list = GlobalKey();
      _new = (id: first, count: count);
    }
    _knowsNew =
        !answer.at.isBefore(_cameAt) ||
        clock.now().difference(_cameAt) > const Duration(seconds: 5);
  }

  /// Everything that is on the screen has been read. A moment later, so that a burst of
  /// messages is one mark and a glance is none.
  void _markRead() {
    if (_marking?.isActive ?? false) return;
    _marking = Timer(const Duration(milliseconds: 500), () {
      final isThere = _list.currentState?.isAtNewest ?? false;
      if (!mounted || !_isOnScreen || !_isCurrent || !isThere) return;
      final talk = ref.read(talkProvider(_id));
      final myId = ref.read(familyNowProvider)?.myId;
      if (talk == null || myId == null || talk.conversation.blocked) return;
      final messages =
          ref.read(timelineProvider(_id)).valueOrNull?.value.messages ?? [];
      // After a silent SOS the server counts as new what was read meanwhile.
      final isCounted = talk.conversation.unread > 0;
      final last =
          unreadIn(messages, myId: myId).lastOrNull ??
          messages.lastWhereOrNull(
            (message) =>
                isCounted && message.fromId != myId && !message.isDeleted,
          );
      if (last != null) unawaited(ref.read(chatActionsProvider).read(last));
    });
  }

  @override
  Widget build(BuildContext context) {
    final talk = ref.watch(talkProvider(_id));
    ref.listen(
      talkProvider(_id).select((talk) => talk?.conversation.unread ?? 0),
      (_, unread) {
        if (unread > 0) _markRead();
      },
    );
    // Everybody one could write to is known without the server. An address that is not
    // among them may still be a conversation with somebody who has left.
    final known = ref.watch(conversationsProvider);
    if (talk == null && (known.hasError || known.hasValue)) {
      final error = known.error;
      return FbPage(
        body: error == null
            ? const FbGone()
            : FbErrorState(
                error: error,
                onRetry: () => ref.invalidate(conversationsProvider),
              ),
      );
    }

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: fbSystemBars(context),
      child: Scaffold(
        backgroundColor: context.colors.ground,
        // What stands at the bottom goes up with the keyboard by itself.
        resizeToAvoidBottomInset: false,
        body: Column(
          children: [
            TalkBar(
              talk: talk,
              onDetails: () => showTalkSheet(context, ref, talk!),
            ),
            Expanded(
              child: MediaQuery.removePadding(
                context: context,
                removeTop: true,
                removeBottom: true,
                child: talk == null ? const _Skeleton() : _messages(talk),
              ),
            ),
          ],
        ),
        bottomNavigationBar: switch (talk) {
          null => null,
          Talk(isWritable: true) => Composer(
            conversationId: talk.id,
            talking: widget.talking,
          ),
          _ => _Closed(talk),
        },
      ),
    );
  }

  Widget _messages(Talk talk) {
    final answer = ref.watch(timelineProvider(_id));
    final unsent = ref.watch(unsentProvider(_id));
    final myId = ref.watch(familyNowProvider.select((family) => family?.myId));
    final known = answer.hasError ? null : answer.valueOrNull;
    if (myId == null) return const SizedBox.shrink();
    if (known == null && unsent.isEmpty) {
      final error = answer.error;
      return error == null || answer.isLoading
          ? const _Skeleton()
          : _InTheMiddle(
              child: error is ApiError && error.isGone
                  ? const FbGone()
                  : FbErrorState(
                      error: error,
                      onRetry: () => ref.invalidate(timelineProvider(_id)),
                    ),
            );
    }

    if (known != null) _findNew(known, myId);
    final timeline = known?.value ?? const Timeline();
    final lines = linesOf(
      myId: myId,
      messages: timeline.messages,
      unsent: unsent,
      firstNew: _new?.id,
      newCount: _new?.count ?? 0,
    );
    if (lines.isEmpty) return _InTheMiddle(child: _Beginning(talk));

    final actions = ref.read(chatActionsProvider);
    return _Quiet(
      conversationId: _id,
      child: MessageList(
        key: _list,
        lines: lines,
        startsAt: _new?.id,
        hasEarlier: !timeline.isComplete,
        loadEarlier: ref.read(timelineProvider(_id).notifier).loadEarlier,
        onSeen: _markRead,
        builder: (line) => LineView(
          line,
          talk: talk,
          onHold: (line) => showMessageSheet(context, ref, talk, line),
          onRetry: (line) => actions.retry(line.unsent!),
        ),
      ),
    );
  }
}

/// While somebody talks, the words behind step back.
class _Quiet extends ConsumerWidget {
  const _Quiet({required this.conversationId, required this.child});

  final String conversationId;
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isOpen = ref.watch(
      recorderProvider(conversationId).select((now) => now.isOpen),
    );
    return IgnorePointer(
      ignoring: isOpen,
      child: AnimatedOpacity(
        opacity: isOpen ? 0.32 : 1,
        duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
        child: child,
      ),
    );
  }
}

/// Scrolls when the keyboard leaves too little room.
class _InTheMiddle extends StatelessWidget {
  const _InTheMiddle({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => FbFadingEnd(
    child: LayoutBuilder(
      builder: (context, space) => SingleChildScrollView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        child: ConstrainedBox(
          constraints: BoxConstraints(
            minHeight: space.maxHeight,
            minWidth: double.infinity,
          ),
          child: Center(child: child),
        ),
      ),
    ),
  );
}

/// Nobody has written yet. A child reads once, and only here, what nobody should have to
/// learn the hard way.
class _Beginning extends ConsumerWidget {
  const _Beginning(this.talk);

  final Talk talk;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final isAlone = talk.isFamily && talk.others.isEmpty;
    final words = isAlone
        ? l10n.chatAloneHint
        : ref.watch(meProvider)?.role == Role.child
        ? l10n.chatSafety
        : null;
    final below = words == null
        ? null
        : ConstrainedBox(
            constraints: BoxConstraints(
              maxWidth: MediaQuery.textScalerOf(context).scale(280),
            ),
            child: FbWholeWords(
              balanced: true,
              child: Text(
                words,
                textAlign: TextAlign.center,
                style: context.type.body.tinted(context.colors.inkSoft),
              ),
            ),
          );
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
      child: talk.isFamily
          ? Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const FbPicture('chat', height: 176),
                const SizedBox(height: 20),
                FbTitle(
                  isAlone ? l10n.chatAlone : l10n.chatFirst,
                  centered: true,
                ),
                if (below != null) ...[const SizedBox(height: 8), below],
              ],
            )
          : below,
    );
  }
}

/// In the place of the field when nobody can write here, or this person nowhere.
class _Closed extends ConsumerWidget {
  const _Closed(this.talk);

  final Talk talk;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final media = MediaQuery.of(context);
    final style = context.type.body.tinted(context.colors.inkSoft);
    final notice = talk.notice;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 8, 20, 8 + media.padding.bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          minHeight: 52,
          maxHeight: math.max(52, media.size.height * 0.4),
        ),
        child: talk.conversation.blocked
            ? Align(
                heightFactor: 1,
                child: SizedBox(
                  width: double.infinity,
                  // A long name gets a line of its own.
                  child: Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: FbSpace.item,
                    children: [
                      Text(
                        l10n.chatBlocked(
                          name: context.format.isolate(talk.title),
                        ),
                        style: style,
                      ),
                      FbButton.outline(
                        l10n.chatUnblock,
                        dense: true,
                        expand: false,
                        onPressed: () =>
                            setBlocked(context, ref, talk, blocked: false),
                      ),
                    ],
                  ),
                ),
              )
            : notice == null
            ? Center(
                heightFactor: 1,
                child: Text(
                  l10n.chatClosed,
                  textAlign: TextAlign.center,
                  style: style,
                ),
              )
            // The address in it can be tapped.
            : FbFadingEnd(
                child: SingleChildScrollView(
                  child: MessageWords(notice, style: style),
                ),
              ),
      ),
    );
  }
}

/// Bubbles without words, for the moment before the first answer.
class _Skeleton extends StatelessWidget {
  const _Skeleton();

  @override
  Widget build(BuildContext context) => Semantics(
    label: context.l10n.coreLoading,
    child: const Align(
      alignment: Alignment.bottomCenter,
      child: Padding(
        padding: EdgeInsets.fromLTRB(20, 0, 20, 12),
        child: FbSkeletonPulse(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: FbSpace.x4,
            children: [
              _Ghost(width: 168),
              _Ghost(width: 212, isMine: true),
              _Ghost(width: 232),
              _Ghost(width: 128),
              _Ghost(width: 176, isMine: true),
            ],
          ),
        ),
      ),
    ),
  );
}

class _Ghost extends StatelessWidget {
  const _Ghost({required this.width, this.isMine = false});

  final double width;
  final bool isMine;

  @override
  Widget build(BuildContext context) => Align(
    alignment: isMine
        ? AlignmentDirectional.centerEnd
        : AlignmentDirectional.centerStart,
    child: FbSkeleton(width: width, height: 44, radius: 20),
  );
}
