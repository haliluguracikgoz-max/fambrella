import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:url_launcher/url_launcher.dart';

/// Opens the dialler with the emergency number of the country the phone is in.
void callEmergency(WidgetRef ref) =>
    unawaited(quietly(ref.read(fbAlertProvider).dialEmergency));

/// Opens the dialler with the number of a person.
void callPhone(BuildContext context, String phone) =>
    unawaited(_open(context, Uri(scheme: 'tel', path: phone)));

bool canCall(Member? member) => (member?.phone ?? '').isNotEmpty;

/// "Ara" at the end of a row about [member], who [canCall]. Of its own, so that a screen
/// reader does not take the whole line for the button.
class CallButton extends StatelessWidget {
  const CallButton(this.member, {super.key});

  final Member member;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    child: FbIconButton(
      FbIcons.phone,
      label: context.l10n.checkinsCallPerson(
        name: context.format.isolate(member.name),
      ),
      onPressed: () => callPhone(context, member.phone!),
    ),
  );
}

/// Opens the app for text messages with [text] in it.
void writeText(BuildContext context, String phone, String? text) => unawaited(
  _open(
    context,
    Uri(
      scheme: 'sms',
      path: phone,
      // Not as `queryParameters`: there a space becomes a plus.
      query: text == null ? null : 'body=${Uri.encodeComponent(text)}',
    ),
  ),
);

/// Opens the map app of the phone with the way to [at].
void showWay(BuildContext context, GeoPoint at, String name) {
  final point = '${at.lat},${at.lng}';
  unawaited(
    _open(
      context,
      Uri.parse('geo:$point?q=$point(${Uri.encodeComponent(name)})'),
    ),
  );
}

Future<void> _open(BuildContext context, Uri uri) async {
  var isOpen = false;
  try {
    isOpen = await launchUrl(uri);
  } on PlatformException {
    // Said below, in the words of the app.
  }
  if (!isOpen && context.mounted) {
    showFbToast(context, context.l10n.coreErrorTitle);
  }
}
