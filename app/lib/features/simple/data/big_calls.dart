import 'package:fambrella/modules/modules.dart';
import 'package:url_launcher/url_launcher.dart';

/// Whom one can call, the close contacts first. Whoever has no number is not there.
final callableProvider = Provider.autoDispose<List<Member>>((ref) {
  final family = ref.watch(familyNowProvider);
  if (family == null) return const [];
  final close = family.me.closeContactIds;
  final all = family.others.where((member) => member.phone != null);
  return [
    for (final id in close) ...all.where((member) => member.id == id),
    ...all.where((member) => !close.contains(member.id)),
  ];
});

/// Opens the phone with the number filled in, where one presses the green button. False
/// on a device that cannot call.
final dialProvider = Provider<Future<bool> Function(String number)>(
  (_) => (number) async {
    try {
      return await launchUrl(Uri(scheme: 'tel', path: number));
    } on Exception {
      return false;
    }
  },
);
