import 'dart:async';

import 'package:fambrella/features/chat/data/quick_replies.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

const quickRepliesPath = '/quick-replies';

/// The answers that go with one tap: change them, sort them, add one.
class QuickRepliesScreen extends ConsumerWidget {
  const QuickRepliesScreen({super.key});

  Future<void> _save(
    BuildContext context,
    WidgetRef ref,
    List<String> replies,
  ) async {
    try {
      await saveQuickReplies(ref, replies);
    } on ApiError catch (e) {
      if (context.mounted) showFbToast(context, e.text(context.l10n));
    }
  }

  /// [place] null: a new one at the end.
  Future<void> _edit(
    BuildContext context,
    WidgetRef ref,
    List<String> replies, {
    int? place,
  }) async {
    final text = await showFbSheet<String>(
      context,
      builder: (_) => _ReplySheet(
        isNew: place == null,
        text: place == null ? null : replies[place],
      ),
    );
    if (text == null || !context.mounted) return;
    final next = [...replies];
    if (place == null) {
      next.add(text);
    } else if (text.isEmpty) {
      next.removeAt(place);
    } else {
      next[place] = text;
    }
    // The same answer twice helps nobody.
    await _save(context, ref, next.toSet().toList());
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final answer = ref.watch(quickRepliesProvider);
    final replies = answer.hasError ? null : answer.valueOrNull?.value;
    final isFull = (replies?.length ?? 0) >= mostQuickReplies;
    return FbPage(
      title: l10n.chatQuickReplies,
      subtitle: l10n.chatQuickRepliesHint,
      bottom: replies == null
          ? null
          : FbButton.outline(
              isFull
                  ? l10n.chatQuickFull(n: mostQuickReplies)
                  : l10n.chatQuickAdd,
              icon: isFull ? null : FbIcons.plus,
              expand: true,
              onPressed: isFull ? null : () => _edit(context, ref, replies),
            ),
      slivers: [
        if (replies == null || replies.isEmpty)
          SliverToBoxAdapter(
            child: FbData(
              value: answer,
              onRetry: () => ref.invalidate(quickRepliesProvider),
              builder: (context, _) => Padding(
                padding: FbSpace.page,
                child: Text(
                  l10n.chatQuickNone,
                  style: context.type.body.tinted(context.colors.inkSoft),
                ),
              ),
            ),
          )
        else
          SliverReorderableList(
            itemCount: replies.length,
            onReorderStart: (_) => HapticFeedback.mediumImpact(),
            onReorder: (from, to) {
              final next = [...replies];
              final moved = next.removeAt(from);
              next.insert(to > from ? to - 1 : to, moved);
              unawaited(_save(context, ref, next));
            },
            proxyDecorator: (child, _, _) => DecoratedBox(
              decoration: BoxDecoration(
                color: context.colors.card,
                boxShadow: [fbShadow(context)],
              ),
              child: child,
            ),
            itemBuilder: (context, i) => ReorderableDelayedDragStartListener(
              key: ValueKey(replies[i]),
              index: i,
              child: Column(
                children: [
                  if (i > 0) const FbHairline(indent: FbSpace.margin),
                  FbRow(
                    title: replies[i],
                    chevron: false,
                    onTap: () => _edit(context, ref, replies, place: i),
                    trailing: ReorderableDragStartListener(
                      index: i,
                      child: SizedBox.square(
                        dimension: 48,
                        child: Icon(
                          FbIcons.dotsSixVertical,
                          color: context.colors.inkSoft,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

/// Answers with the new words, or with nothing at all for "delete".
class _ReplySheet extends StatefulWidget {
  const _ReplySheet({required this.isNew, required this.text});

  final bool isNew;
  final String? text;

  @override
  State<_ReplySheet> createState() => _ReplySheetState();
}

class _ReplySheetState extends State<_ReplySheet> {
  late final _text = TextEditingController(text: widget.text);

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _close(String text) => Navigator.of(context).pop(text);

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return FbSheet(
      title: widget.isNew ? l10n.chatQuickAdd : l10n.coreEdit,
      actions: [
        ValueListenableBuilder(
          valueListenable: _text,
          builder: (context, value, _) {
            final words = value.text.trim();
            return FbButton(
              l10n.coreSave,
              onPressed: words.isEmpty ? null : () => _close(words),
            );
          },
        ),
        if (!widget.isNew)
          FbButton.quiet(
            l10n.coreDelete,
            icon: FbIcons.trash,
            expand: true,
            onPressed: () => _close(''),
          ),
      ],
      children: [
        Padding(
          padding: FbSpace.page,
          child: FbTextField(
            controller: _text,
            autofocus: true,
            spokenLabel: l10n.chatQuickAdd,
            maxLength: longestQuickReply,
            textCapitalization: TextCapitalization.sentences,
            onSubmitted: (text) {
              if (text.trim().isNotEmpty) _close(text.trim());
            },
          ),
        ),
      ],
    );
  }
}
