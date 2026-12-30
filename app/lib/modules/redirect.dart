import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

/// The zone the app runs in. The router reads it before it asks anything.
///
/// go_router asks its redirects in a zone of its own, and no error ever leaves it. A read
/// of the server that began there and failed would leave everybody waiting who asks for
/// its `future`, for ever. So whatever a redirect wants to know is read out here.
final appZoneProvider = Provider<Zone>((_) => Zone.current);

/// The `redirect` of a route that depends on something:
/// `redirect: redirectWith((read, _) => read(sentCodeProvider) == null ? … : null)`.
GoRouterRedirect redirectWith(
  FutureOr<String?> Function(
    T Function<T>(ProviderListenable<T> provider) read,
    GoRouterState state,
  )
  ask,
) => (context, state) {
  final container = ProviderScope.containerOf(context, listen: false);
  return container.read(appZoneProvider).run(() => ask(container.read, state));
};
