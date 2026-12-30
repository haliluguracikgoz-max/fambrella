import 'dart:convert';

import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/services.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:fambrella/domain/sharing/shares.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Changes how I share my position.
///
/// It is never kept for later: whoever switches somebody off has to know whether it
/// worked. So everything here throws when the server did not take it.
class ShareSwitch {
  ShareSwitch(this._ref);

  final Ref _ref;

  /// How I shared before I switched somebody off for good. The server only knows what
  /// counts now.
  static const _key = 'user.sharing.before';

  /// Towards [memberId], or towards everybody and whoever joins later.
  Future<void> set(ShareChange change, {String? memberId}) async {
    final family = _ref.read(familyPathProvider);
    final before = _ref.read(sharesProvider).valueOrNull?.value;
    final path = memberId == null ? '/shares' : '/shares/$memberId';
    await _ref
        .read(sharesProvider.notifier)
        .change(
          (shares) => shares.after(change, memberId: memberId),
          () => _ref
              .read(apiProvider)
              .sendNow('PUT', '$family$path', body: change.json),
        );
    if (change.mode == ShareMode.off && change.until == null) {
      await _remember([
        for (final share in before?.items ?? const <MemberShare>[])
          if (memberId == null || share.memberId == memberId) share,
      ]);
    }
  }

  /// What one tap brings back for somebody who is switched off. Null when nobody knows
  /// what it was: then the person has to say it, because it could be more than before.
  ShareChange? backFor(MemberShare share) {
    if (share.mine.ends != null && share.mine.mode != ShareMode.off) {
      return const ShareChange.back();
    }
    final mode = _before[share.memberId];
    return mode == null || mode == ShareMode.off ? null : ShareChange(mode);
  }

  /// Switches everybody on again who was on before. False when nobody knows who that
  /// was.
  Future<bool> bringEverybodyBack() async {
    final items = _ref.read(sharesProvider).valueOrNull?.value.items ?? [];
    final back = {for (final share in items) share.memberId: ?backFor(share)};
    if (back.isEmpty) return false;
    final first = back.values.first;
    final isTheSame =
        back.length == items.length &&
        back.values.every((change) => change.mode == first.mode);
    if (isTheSame) {
      // In one step, and it counts for whoever joins later, as before.
      await set(first);
    } else {
      for (final MapEntry(key: memberId, value: change) in back.entries) {
        await set(change, memberId: memberId);
      }
    }
    return true;
  }

  /// What was open only for an hour does not come back for good.
  static ShareMode _lasting(Share share) =>
      share.now.index > share.mode.index ? share.now : share.mode;

  Map<String, ShareMode> get _before {
    final text = _ref.read(settingsStoreProvider)[_key];
    if (text == null) return const {};
    return {
      for (final MapEntry(:key, :value) in (jsonDecode(text) as Json).entries)
        key: parseChoice('$value', ShareMode.values, or: ShareMode.off),
    };
  }

  Future<void> _remember(List<MemberShare> shares) => _ref
      .read(settingsStoreProvider)
      .set(
        _key,
        jsonEncode({
          for (final MapEntry(:key, :value) in _before.entries) key: value.wire,
          for (final share in shares) share.memberId: _lasting(share.mine).wire,
        }),
      );
}

final shareSwitchProvider = Provider<ShareSwitch>(ShareSwitch.new);
