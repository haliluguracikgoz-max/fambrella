import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

/// Small faces at the end of a line. Null when there are none.
FbAvatarStack? facesOf(List<Member> people, {double size = 28, int max = 4}) =>
    people.isEmpty
    ? null
    : FbAvatarStack(
        size: size,
        max: max,
        people: [
          for (final member in people)
            (
              name: member.name,
              colorIndex: member.colorIndex,
              photoUrl: member.photoUrl,
            ),
        ],
      );

bool canCall(Member? member) => (member?.phone ?? '').isNotEmpty;

void callPerson(Member member) =>
    unawaited(quietly(() => launchUrl(Uri(scheme: 'tel', path: member.phone))));

/// Says what went wrong and leaves everything as it is.
Future<void> orSay(BuildContext context, Future<void> Function() action) async {
  try {
    await action();
  } on ApiError catch (error) {
    if (context.mounted) showFbToast(context, error.text(context.l10n));
  }
}
