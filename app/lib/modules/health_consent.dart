import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/modules/links.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

/// Before the first medicine, health card or mood of the person: may we store it?
/// Asks only when there is no yes yet.
///
/// ```dart
/// if (!await ensureHealthConsent(context)) return;
/// ```
Future<bool> ensureHealthConsent(BuildContext context) async {
  final user = ProviderScope.containerOf(
    context,
    listen: false,
  ).read(userProvider);
  if (user != null && user.agreesTo(ConsentKind.health)) return true;
  return await context.push<bool>(Links.healthConsent) ?? false;
}
