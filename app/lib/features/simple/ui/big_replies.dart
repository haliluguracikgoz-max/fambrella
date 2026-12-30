import 'dart:async';

import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/features/simple/ui/big_page.dart';
import 'package:fambrella/features/simple/ui/big_tile.dart';
import 'package:fambrella/features/simple/ui/big_scroll.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// What somebody wants to send.
typedef BigReply = ({String text, bool isReady});

/// "Yanıt seç": one tap says it. The last tile is for one's own words.
class BigReplies extends ConsumerWidget {
  const BigReplies({super.key});

  static Future<BigReply?> open(BuildContext context) => Navigator.of(
    context,
  ).push(MaterialPageRoute(builder: (_) => const BigReplies()));

  Future<void> _write(BuildContext context) async {
    final text = await Navigator.of(
      context,
    ).push<String>(MaterialPageRoute(builder: (_) => const _Writing()));
    if (text == null || !context.mounted) return;
    Navigator.pop<BigReply>(context, (text: text, isReady: false));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final replies =
        ref.watch(quickRepliesProvider).valueOrNull?.value ??
        firstQuickReplies(l10n);
    return BigPage(
      title: l10n.simpleChatReply,
      child: BigTiles([
        for (final text in replies)
          BigTile(
            label: text,
            onTap: () =>
                Navigator.pop<BigReply>(context, (text: text, isReady: true)),
          ),
        BigTile(
          icon: FbIcons.pencilSimple,
          label: l10n.simpleChatOwn,
          onTap: () => unawaited(_write(context)),
        ),
      ], highest: 112),
    );
  }
}

/// One's own words, with everything else out of the way of the keyboard.
class _Writing extends StatefulWidget {
  const _Writing();

  @override
  State<_Writing> createState() => _WritingState();
}

class _WritingState extends State<_Writing> {
  /// As the server allows it.
  static const _most = 4000;

  final _text = TextEditingController();

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final c = context.colors;
    // As every field of the app, only larger.
    OutlineInputBorder border(Color color, double width) => OutlineInputBorder(
      borderRadius: FbRadius.cardAll,
      borderSide: BorderSide(color: color, width: width),
    );
    return BigPage(
      actions: [
        ValueListenableBuilder(
          valueListenable: _text,
          builder: (context, value, _) {
            final text = value.text.trim();
            return FbButton(
              l10n.chatSend,
              tall: true,
              onPressed: text.isEmpty
                  ? null
                  : () => Navigator.pop(context, text),
            );
          },
        ),
      ],
      child: TextField(
        controller: _text,
        autofocus: true,
        expands: true,
        maxLines: null,
        maxLength: _most,
        textAlignVertical: TextAlignVertical.top,
        textCapitalization: TextCapitalization.sentences,
        style: context.type.title.copyWith(fontWeight: FontWeight.w400),
        cursorColor: c.rain,
        decoration: InputDecoration(
          hintText: l10n.chatHint,
          counterText: '',
          filled: true,
          fillColor: c.card,
          enabledBorder: border(c.line, 1),
          focusedBorder: border(c.rain, 2),
          contentPadding: const EdgeInsets.all(FbSpace.x4),
        ),
      ),
    );
  }
}
