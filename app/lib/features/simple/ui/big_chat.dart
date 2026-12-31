import 'dart:async';
import 'dart:math' as math;

import 'package:clock/clock.dart';
import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/features/simple/data/big_talks.dart';
import 'package:fambrella/features/simple/simple_links.dart';
import 'package:fambrella/features/simple/ui/big_listen.dart';
import 'package:fambrella/features/simple/ui/big_message.dart';
import 'package:fambrella/features/simple/ui/big_notice.dart';
import 'package:fambrella/features/simple/ui/big_page.dart';
import 'package:fambrella/features/simple/ui/big_people.dart';
import 'package:fambrella/features/simple/ui/big_replies.dart';
import 'package:fambrella/features/simple/ui/big_scroll.dart';
import 'package:fambrella/features/simple/ui/big_sent.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Mesajlar" without a conversation. It goes on to the one that matters most, whose
/// address then stands for this page: its notifications stay quiet while it is open.
class BigChatFinder extends ConsumerStatefulWidget {
  const BigChatFinder({super.key});

  @override
  ConsumerState<BigChatFinder> createState() => _BigChatFinderState();
}

class _BigChatFinderState extends ConsumerState<BigChatFinder> {
  @override
  void initState() {
    super.initState();
    ref.listenManual<List<Talk>?>(
      bigTalksProvider,
      (_, talks) => _open(talks),
      fireImmediately: true,
    );
  }

  void _open(List<Talk>? talks) {
    final id = talks == null ? null : talkToOpen(talks)?.id;
    if (id == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      whenInFront(context, () => context.pushReplacement(SimpleLinks.chat(id)));
    });
  }

  @override
  Widget build(BuildContext context) => BigPage(
    title: context.l10n.chatTitle,
    child: const FbSkeletonRows(count: 3, avatar: false),
  );
}

/// What stands in the way, on a page of its own.
typedef _Problem = ({
  String title,
  String? line,
  bool needsSetting,
  bool mayWrite,
});

/// One conversation: what was said last in large letters, and two ways to answer.
class BigChat extends ConsumerStatefulWidget {
  const BigChat(this.id, {super.key});

  final String id;

  @override
  ConsumerState<BigChat> createState() => _BigChatState();
}

class _BigChatState extends ConsumerState<BigChat> {
  /// So many older messages come with one tap.
  static const _more = 5;

  late final Recorder _recorder;
  late final AppLifecycleListener _app;
  final _scroll = ScrollController();
  final _newKey = GlobalKey();
  bool _isOnScreen = true;
  bool _isCurrent = true;
  Timer? _marking;

  /// Where the page begins, and the first message that had not been read.
  String? _firstId;
  ({String id, int count})? _new;
  bool _knowsNew = false;
  final DateTime _cameAt = clock.now();

  /// The last line that was on the page, to see that another one has come.
  String? _lastId;
  bool _isLoading = false;

  /// Where the page began before older messages came.
  String? _seenId;
  final _seenKey = GlobalKey();

  /// What has just been said is told on a page of its own, from the tap on. The id is
  /// there as soon as the phone has kept the message.
  bool _isTelling = false;
  String? _toldId;
  _Problem? _problem;

  String get _id => widget.id;

  @override
  void initState() {
    super.initState();
    _recorder = ref.read(recorderProvider(_id).notifier);
    _scroll.addListener(_markRead);
    _app = AppLifecycleListener(
      onHide: () {
        _isOnScreen = false;
        _interrupt();
      },
      onResume: () {
        _isOnScreen = true;
        _markRead();
      },
    );
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final isCurrent = ModalRoute.of(context)?.isCurrent ?? true;
    if (isCurrent == _isCurrent) return;
    _isCurrent = isCurrent;
    if (isCurrent) {
      _markRead();
    } else {
      _interrupt();
    }
  }

  @override
  void dispose() {
    _app.dispose();
    _marking?.cancel();
    _interrupt();
    _scroll.dispose();
    super.dispose();
  }

  /// A question or an alarm has come on top. What was said until now is kept.
  void _interrupt() {
    // Not in the middle of building or taking the page down.
    scheduleMicrotask(() => unawaited(_recorder.interrupt()));
  }

  /// See `ConversationScreen`: what waits is known with the first answer of the server.
  void _find(Cached<Timeline> answer, String myId) {
    if (_knowsNew) return;
    final messages = answer.value.messages;
    final first = _new?.id ?? unreadIn(messages, myId: myId).firstOrNull?.id;
    var from = messages.length - 3;
    if (first != null) {
      final at = messages.indexWhere((message) => message.id == first);
      from = math.min(from, at);
      final isKnown = _new?.id == first;
      _new = (
        id: first,
        count: messages
            .skip(math.max(0, at))
            .where((message) => message.fromId != myId && !message.isDeleted)
            .length,
      );
      if (!isKnown) _lastId = null;
    }
    _firstId = messages.isEmpty ? null : messages[math.max(0, from)].id;
    _knowsNew =
        !answer.at.isBefore(_cameAt) ||
        clock.now().difference(_cameAt) > const Duration(seconds: 5);
  }

  /// A moment later, so that a glance is none.
  void _markRead() {
    if (_marking?.isActive ?? false) return;
    _marking = Timer(const Duration(milliseconds: 500), () {
      if (!mounted || !_isOnScreen || !_isCurrent || !_scroll.hasClients) {
        return;
      }
      if (_scroll.position.extentAfter > 40) return;
      final myId = ref.read(familyNowProvider)?.myId;
      if (myId == null) return;
      final messages =
          ref.read(timelineProvider(_id)).valueOrNull?.value.messages ?? [];
      final last = newestToRead(
        messages,
        myId: myId,
        unread: ref.read(talkProvider(_id))?.conversation.unread ?? 0,
      );
      if (last != null) unawaited(ref.read(chatActionsProvider).read(last));
    });
  }

  /// To the first new message, or to the end. Later only along with whoever is there.
  void _follow(String? lastId) {
    if (lastId == _lastId) return;
    final isFirst = _lastId == null;
    final isAtEnd = _scroll.hasClients && _scroll.position.extentAfter < 120;
    _lastId = lastId;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_scroll.hasClients) return;
      final end = _scroll.position.maxScrollExtent;
      if (isFirst) {
        final news = _newKey.currentContext;
        if (news == null) {
          _scroll.jumpTo(end);
        } else {
          unawaited(Scrollable.ensureVisible(news));
        }
      } else if (isAtEnd) {
        if (context.reduceMotion) {
          _scroll.jumpTo(end);
        } else {
          unawaited(
            _scroll.animateTo(
              end,
              duration: FbMotion.turn,
              curve: FbMotion.ease,
            ),
          );
        }
      }
      _markRead();
    });
  }

  Future<void> _showEarlier() async {
    List<ChatMessage> messages() =>
        ref.read(timelineProvider(_id)).valueOrNull?.value.messages ?? const [];
    int first() => messages().indexWhere((message) => message.id == _firstId);
    final isComplete =
        ref.read(timelineProvider(_id)).valueOrNull?.value.isComplete ?? true;
    if (first() < _more && !isComplete) {
      setState(() => _isLoading = true);
      final hasCome = await ref
          .read(timelineProvider(_id).notifier)
          .loadEarlier();
      if (!mounted) return;
      setState(() => _isLoading = false);
      if (!hasCome) showFbToast(context, context.l10n.chatEarlierFailed);
    }
    final from = math.max(0, first() - _more);
    if (messages().isEmpty || messages()[from].id == _firstId) return;
    setState(() {
      _seenId = _firstId;
      _firstId = messages()[from].id;
      _knowsNew = true;
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final seen = _seenKey.currentContext;
      if (seen == null) return;
      // Above it stands the last of those that have come.
      unawaited(Scrollable.ensureVisible(seen, alignment: 0.6));
    });
  }

  Future<void> _choosePerson() async {
    final id = await BigPeople.open(context);
    if (id != null && id != _id && mounted) _open(id);
  }

  void _open(String id) =>
      whenInFront(context, () => context.pushReplacement(SimpleLinks.chat(id)));

  Future<void> _reply() async {
    final reply = await BigReplies.open(context);
    if (reply == null || !mounted) return;
    await _tell(
      () => ref
          .read(chatActionsProvider)
          .write(_id, reply.text, quick: reply.isReady),
    );
  }

  /// Null when there is nothing to send any more.
  Future<void> _tell(Future<String?> Function() send) async {
    setState(() {
      _isTelling = true;
      _toldId = null;
    });
    final id = await send();
    if (!mounted) return;
    setState(() {
      _isTelling = id != null;
      _toldId = id;
    });
  }

  Future<void> _talk() async {
    // It would be heard in the recording.
    unawaited(ref.read(playerProvider(_id).notifier).stop());
    var problem = await _recorder.begin();
    // Nobody holds a button here, so it goes on after the question of the system.
    if (problem == RecorderProblem.allowedNow && mounted) {
      problem = await _recorder.begin();
    }
    if (problem == null || !mounted) return;
    final l10n = context.l10n;
    switch (problem) {
      case RecorderProblem.notAllowed:
        _say(l10n.chatNotAllowedTitle, needsSetting: true, mayWrite: true);
      case RecorderProblem.noRoom:
        _say(l10n.simpleChatNoVoice, line: l10n.chatNoRoom, mayWrite: true);
      case RecorderProblem.failed || RecorderProblem.allowedNow:
        _say(
          l10n.simpleChatNoVoice,
          line: l10n.chatRecordFailed,
          mayWrite: true,
        );
    }
  }

  Future<void> _sendVoice() async {
    final actions = ref.read(chatActionsProvider);
    await _tell(() async {
      final recording = await _recorder.take();
      return recording == null ? null : actions.speak(_id, recording);
    });
    if (!mounted || _isTelling) return;
    _say(context.l10n.simpleChatNoVoice, line: context.l10n.chatRecordLost);
  }

  /// With [mayWrite] there is another way to say it.
  void _say(
    String title, {
    String? line,
    bool needsSetting = false,
    bool mayWrite = false,
  }) => setState(
    () => _problem = (
      title: title,
      line: line,
      needsSetting: needsSetting,
      mayWrite: mayWrite,
    ),
  );

  /// Whoever comes back from there can speak at once.
  Future<void> _openSetting() async {
    await quietly(ref.read(fbCoreProvider).openAppSettings);
    if (mounted) _goOn();
  }

  /// Back to the conversation, to its end.
  void _goOn() => setState(() {
    _isTelling = false;
    _problem = null;
    _lastId = null;
    _new = null;
    _knowsNew = true;
  });

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final recorder = recorderProvider(_id).select((now) => now.isIdle);
    final isQuiet = ref.watch(recorder);
    ref.listen(recorder, (_, isQuiet) {
      // The conversation comes back at its end.
      if (isQuiet) _lastId = null;
    });
    final closedId = ref.watch(refusedForGoodProvider).valueOrNull;
    if (_problem case final problem?) {
      return BigNotice(
        above: problem.needsSetting
            ? const BigNoted(FbIcons.microphoneSlash)
            : null,
        title: problem.title,
        line: problem.line,
        actions: [
          if (problem.needsSetting)
            FbButton(
              l10n.simpleChatAllow,
              tall: true,
              onPressed: () => unawaited(_openSetting()),
            )
          else
            FbButton(l10n.simpleFine, tall: true, onPressed: _goOn),
          if (problem.mayWrite)
            FbButton.outline(
              l10n.simpleChatReply,
              tall: true,
              onPressed: () {
                _goOn();
                unawaited(_reply());
              },
            ),
        ],
      );
    }
    if (_isTelling) {
      return BigSent(
        _id,
        messageId: _toldId,
        isClosed: closedId != null && closedId == _toldId,
        onDone: _goOn,
      );
    }
    if (!isQuiet) {
      return BigListen(_id, onSend: () => unawaited(_sendVoice()));
    }

    final talk = ref.watch(talkProvider(_id));
    final known = ref.watch(conversationsProvider);
    if (talk == null) {
      final isGone = known.hasError || known.hasValue;
      return BigPage(
        title: l10n.chatTitle,
        child: isGone
            ? const Center(child: FbGone())
            : const FbSkeletonRows(count: 3, avatar: false),
      );
    }
    final talks = ref.watch(bigTalksProvider) ?? const <Talk>[];
    final elsewhere = talks.where((other) => other.id != _id && hasNews(other));
    final canAnswer = talk.isWritable && talk.others.isNotEmpty;
    return BigPage(
      title: talk.title,
      end: talks.length < 2
          ? null
          : BigLink(
              icon: FbIcons.users,
              label: l10n.simpleChatPeople,
              onTap: () => unawaited(_choosePerson()),
            ),
      actions: [
        if (canAnswer)
          FbTwoButtons(
            FbButton(
              l10n.simpleChatTalk,
              icon: FbIcons.microphone,
              tall: true,
              onPressed: () => unawaited(_talk()),
            ),
            FbButton.outline(
              l10n.simpleChatReply,
              tall: true,
              onPressed: () => unawaited(_reply()),
            ),
          ),
      ],
      child: _content(talk, talkToOpen([...elsewhere])),
    );
  }

  /// The messages, below what is new [elsewhere].
  Widget _content(Talk talk, Talk? elsewhere) {
    Widget below(Widget messages, {bool isLit = true}) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: FbSpace.item,
      children: [
        if (elsewhere != null)
          BigNewsBanner(
            elsewhere,
            isLit: isLit,
            onTap: () => _open(elsewhere.id),
          ),
        Expanded(child: messages),
      ],
    );
    final answer = ref.watch(timelineProvider(_id));
    final unsent = ref.watch(unsentProvider(_id));
    final myId = ref.watch(familyNowProvider.select((family) => family?.myId));
    final known = answer.hasError ? null : answer.valueOrNull;
    if (myId == null) return const SizedBox.shrink();
    if (known == null && unsent.isEmpty) {
      final error = answer.error;
      return below(
        error == null || answer.isLoading
            ? const SingleChildScrollView(
                physics: NeverScrollableScrollPhysics(),
                child: FbSkeletonRows(count: 3, avatar: false),
              )
            : BigScroll(
                child: FbErrorState(
                  error: error,
                  onRetry: () => ref.invalidate(timelineProvider(_id)),
                ),
              ),
      );
    }
    if (known != null) _find(known, myId);
    final timeline = known?.value ?? const Timeline();
    final (:lines, :hasEarlier) = linesFrom(
      linesOf(
        myId: myId,
        messages: timeline.messages,
        unsent: unsent,
        firstNew: _new?.id,
        newCount: _new?.count ?? 0,
      ),
      firstId: _firstId,
      isComplete: timeline.isComplete,
    );
    _follow(lines.lastOrNull?.id);
    final heard = ref.watch(heardProvider);
    final (:id, :isNew) = voiceToHear(
      lines,
      isUnheard: heard.isNew,
      hasNewsElsewhere: elsewhere != null,
    );
    final l10n = context.l10n;
    final note = !talk.isWritable
        ? talk.notice ?? l10n.chatClosed
        : isWaitedFor(talk)
        ? l10n.coreAppOff
        : null;
    return below(
      isLit: !isNew,
      BigScroll(
        controller: _scroll,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: FbSpace.item,
          children: [
            if (hasEarlier && lines.isNotEmpty)
              FbButton.outline(
                l10n.simpleChatEarlier,
                tall: true,
                busy: _isLoading,
                onPressed: () => unawaited(_showEarlier()),
              ),
            if (lines.isEmpty)
              _Words(
                talk.others.isEmpty ? l10n.chatAlone : l10n.simpleChatNone,
              ),
            for (final (i, line) in lines.indexed) ...[
              if (_dayAbove(line, isFirst: i == 0) case final day?) _Words(day),
              if (line.newCount > 0)
                _Words(
                  key: _newKey,
                  l10n.chatNew(n: line.newCount),
                  isImportant: true,
                ),
              BigMessage(
                key: line.id == _seenId ? _seenKey : ValueKey(line.id),
                line,
                talk: talk,
                isLit: line.id == id,
                onVoiceProblem: (problem) =>
                    _say(l10n.simpleChatNotHeard, line: problem),
              ),
            ],
            if (note != null) _Words(note),
          ],
        ),
      ),
    );
  }

  /// "Dün" where another day begins. Today needs no word at the top of the page.
  String? _dayAbove(Line line, {required bool isFirst}) {
    if (!line.startsDay && !isFirst) return null;
    final format = context.format;
    final isToday = DateUtils.isSameDay(line.at.toLocal(), format.now);
    if (isToday && isFirst) return null;
    return format.sentence(format.day(line.at));
  }
}

class _Words extends StatelessWidget {
  const _Words(this.text, {this.isImportant = false, super.key});

  final String text;
  final bool isImportant;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: FbSpace.x1),
    child: Text(
      text,
      style: context.type.heading
          .copyWith(fontWeight: isImportant ? FontWeight.w600 : FontWeight.w400)
          .tinted(isImportant ? context.colors.ink : context.colors.inkSoft),
    ),
  );
}
