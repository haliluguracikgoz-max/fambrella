import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Whether the phone has any network. Having one does not mean that our server can
/// be reached; use it to try again at the right moment, not to forbid something.
final networkProvider = StreamProvider<bool>((ref) async* {
  final connectivity = Connectivity();
  bool any(List<ConnectivityResult> results) =>
      results.any((r) => r != ConnectivityResult.none);
  yield any(await connectivity.checkConnectivity());
  yield* connectivity.onConnectivityChanged.map(any).distinct();
});

/// Calls [action] every time the network comes back.
void onNetworkBack(Ref ref, void Function() action) {
  ref.listen(networkProvider, (before, now) {
    if (now.valueOrNull == true && before?.valueOrNull == false) action();
  });
}
