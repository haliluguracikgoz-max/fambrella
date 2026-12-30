import 'dart:async';

import 'package:fambrella/features/simple/data/big_sounds.dart';
import 'package:fambrella/features/simple/data/ok_state.dart';
import 'package:fambrella/features/simple/ui/big_tile.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// "İyiyim": one tap tells the family, and the tile itself says what became of it. Also
/// the answer to whoever asks "Nasılsın?".
class OkTile extends ConsumerStatefulWidget {
  const OkTile({super.key});

  @override
  ConsumerState<OkTile> createState() => _OkTileState();
}

class _OkTileState extends ConsumerState<OkTile> {
  static const _shown = Duration(seconds: 3);

  /// Stands on the tile for a moment instead of its word.
  String? _answer;
  bool _isForLater = false;
  Timer? _over;

  @override
  void dispose() {
    _over?.cancel();
    super.dispose();
  }

  Future<void> _say() async {
    unawaited(HapticFeedback.mediumImpact());
    final l10n = context.l10n;
    if (ref.read(familyNowProvider)?.others.isEmpty ?? false) {
      return _show(l10n.simpleOkNobody);
    }
    await sayOk(ref);
    // Pressed again within the minute: they have heard it already.
    if (mounted && ref.read(okStateProvider) == OkState.arrived) _hasArrived();
  }

  void _hasArrived() {
    final others = ref.read(familyNowProvider)?.others ?? const [];
    final isHeard = others.isEmpty || others.any((one) => !one.hearsNothing);
    final l10n = context.l10n;
    final told = isHeard ? l10n.simpleOkTold : l10n.simpleOkUnseen;
    if (_answer == told) return;
    _show(
      told,
      sound: isHeard ? BigSound.done : BigSound.noted,
      isForLater: !isHeard,
    );
  }

  void _follow(OkState? before, OkState now) {
    if (before == null || before == now || now != OkState.waiting) return;
    unawaited(ref.read(bigSoundProvider)(BigSound.noted));
  }

  void _show(String answer, {BigSound? sound, bool isForLater = false}) {
    if (sound != null) unawaited(ref.read(bigSoundProvider)(sound));
    setState(() {
      _answer = answer;
      _isForLater = isForLater;
    });
    _over?.cancel();
    _over = Timer(_shown, () => setState(() => _answer = null));
  }

  @override
  Widget build(BuildContext context) {
    ref
      ..listen(okStateProvider, _follow)
      ..listen(okArrivedProvider, (_, _) => _hasArrived());
    final l10n = context.l10n;
    final state = ref.watch(okStateProvider);
    return Semantics(
      liveRegion: _answer != null || state != OkState.arrived,
      child: BigTile(
        icon: (_answer == null ? state == OkState.waiting : _isForLater)
            ? FbIcons.clock
            : FbIcons.check,
        label:
            _answer ??
            (state == OkState.sending ? l10n.simpleOkTelling : l10n.simpleOk),
        line: _answer != null
            ? null
            : switch (state) {
                OkState.waiting => l10n.simpleOkWaiting,
                OkState.refused => l10n.simpleOkFailed,
                _ => _asking(ref.watch(questionToMeProvider)),
              },
        tone: BigTone.main,
        onTap: () => unawaited(_say()),
      ),
    );
  }

  /// "Ayşe soruyor", as long as I have not answered.
  String? _asking(Checkin? question) {
    if (question == null) return null;
    final names = [
      for (final id in question.fromIds)
        ?ref.watch(memberProvider(id))?.firstName,
    ];
    return names.isEmpty
        ? null
        : context.l10n.simpleAsking(
            count: names.length,
            names: context.format.names(names),
          );
  }
}
