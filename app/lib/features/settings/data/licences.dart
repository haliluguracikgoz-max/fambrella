import 'package:collection/collection.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// Everything others have written for this app, with the licences that ask to be shown,
/// by the name of the package.
final licencesProvider =
    FutureProvider.autoDispose<Map<String, List<LicenseEntry>>>((ref) async {
      final byPackage = <String, List<LicenseEntry>>{};
      await for (final entry in LicenseRegistry.licenses) {
        for (final package in entry.packages) {
          (byPackage[package] ??= []).add(entry);
        }
      }
      return {
        for (final name in byPackage.keys.sorted(
          (a, b) => compareAsciiLowerCaseNatural(a, b),
        ))
          name: byPackage[name]!,
      };
    });
