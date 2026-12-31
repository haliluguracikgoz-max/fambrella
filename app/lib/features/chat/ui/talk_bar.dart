import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/features/chat/data/typing.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

/// The head of a conversation: who it is with, and what is true about them right now.
/// A touch opens everything one can set here.
class TalkBar extends ConsumerWidget {
  const TalkBar({required this.talk, required this.onDetails, super.key});

  /// Null while nothing is known yet.
  final Talk? talk;
  final VoidCallback onDetails;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final l10n = context.l10n;
    final talk = this.talk;
    final partner = talk?.partner;
    final phone = partner?.phone;
    final other = talk?.other;

    return DecoratedBox(
      decoration: BoxDecoration(
        border: Border(bottom: BorderSide(color: c.line)),
      ),
      child: SafeArea(
        bottom: false,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 57),
          child: Stack(
            alignment: AlignmentDirectional.centerStart,
            children: [
              Padding(
                padding: EdgeInsetsDirectional.only(
                  start: 52,
                  end: phone == null ? 0 : 4,
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Semantics(
                        button: talk != null,
                        hint: talk == null ? null : l10n.chatInfo,
                        child: FbTap(
                          onTap: talk == null ? null : onDetails,
                          child: ConstrainedBox(
                            constraints: const BoxConstraints(minHeight: 56),
                            child: Padding(
                              padding: EdgeInsetsDirectional.only(
                                start: other == null ? 4 : 0,
                                end: phone == null ? FbSpace.margin : 8,
                                top: 4,
                                bottom: 4,
                              ),
                              child: Row(
                                children: [
                                  // Plain, because the words beside it say how
                                  // things are. But what is written to somebody
                                  // whose app is off does not reach them, and
                                  // that has to catch the eye.
                                  if (other != null) ...[
                                    FbAvatar(
                                      name: other.name,
                                      colorIndex: other.colorIndex,
                                      photoUrl: other.photoUrl,
                                      size: 36,
                                      state: partner != null && _isOff(partner)
                                          ? partner.avatarState
                                          : FbPersonState.ok,
                                    ),
                                    const SizedBox(width: 10),
                                  ],
                                  if (talk != null) ...[
                                    Expanded(child: _Words(talk)),
                                    if (talk.isFamily &&
                                        talk.others.isNotEmpty) ...[
                                      const SizedBox(width: 12),
                                      FbAvatarStack(
                                        people: [
                                          for (final person in talk.others)
                                            (
                                              name: person.name,
                                              colorIndex: person.colorIndex,
                                              photoUrl: person.photoUrl,
                                            ),
                                        ],
                                      ),
                                    ],
                                  ],
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                    if (phone != null)
                      FbIconButton(
                        FbIcons.phone,
                        label: l10n.chatCall,
                        onPressed: () => quietly(
                          () => launchUrl(Uri(scheme: 'tel', path: phone)),
                        ),
                      ),
                  ],
                ),
              ),
              Padding(
                padding: const EdgeInsetsDirectional.only(start: 4),
                child: FbIconButton(
                  FbIcons.arrowLeft,
                  label: l10n.coreBack,
                  onPressed: () => fbGoBack(context),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

bool _isOff(Member person) => person.presence?.isOff ?? false;

/// The name, and below it the one thing that matters now: that there is no internet,
/// that somebody is writing, or where the other person is.
class _Words extends ConsumerWidget {
  const _Words(this.talk);

  final Talk talk;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = context.type;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Semantics(
          header: true,
          child: FbWholeWords(
            child: Text(
              talk.title,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: t.heading,
            ),
          ),
        ),
        FbLiveBuilder(
          builder: (context) {
            final line = _line(context, ref);
            if (line == null) return const SizedBox.shrink();
            return Text(
              line,
              style: t.caption.tabular.tinted(context.colors.inkSoft),
            );
          },
        ),
      ],
    );
  }

  String? _line(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final isOffline = ref.watch(networkProvider).valueOrNull == false;
    if (isOffline) return l10n.chatOffline;
    final typing = ref.watch(typingProvider(talk.id));
    if (typing.isNotEmpty) {
      if (!talk.isFamily) return l10n.chatTyping;
      final name = talk.authors[typing.first]?.name;
      return typing.length > 1
          ? l10n.chatTypingMany(n: typing.length)
          : name == null
          ? l10n.chatTyping
          : l10n.chatTypingName(name: context.format.isolate(name));
    }
    final partner = talk.partner;
    if (partner == null || talk.conversation.blocked) return null;
    final hidden = ref.watch(locationsProvider).valueOrNull?.value.hidden;
    if (hidden?[partner.id] != null && !_isOff(partner)) return null;
    return ref.watch(wordsProvider)(partner, context.format).status(l10n);
  }
}
