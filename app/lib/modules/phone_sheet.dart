import 'dart:async';

import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The number on which my family calls me. Somebody in the family may have entered it
/// for me.
final myPhoneProvider = Provider.autoDispose<PhoneNumber?>((ref) {
  final kept = ref.watch(meProvider)?.phone ?? ref.watch(userProvider)?.phone;
  return kept == null ? null : PhoneNumber.parse(kept);
});

/// "Ailen seni hangi numaradan arasın?", or the number of [member] when somebody else
/// enters it. Saves by itself and closes when the server has it. Left empty, there is
/// none any more.
Future<void> showPhoneSheet(BuildContext context, {Member? member}) =>
    showFbSheet<void>(context, builder: (_) => _PhoneSheet(member));

class _PhoneSheet extends ConsumerStatefulWidget {
  const _PhoneSheet(this.member);

  final Member? member;

  @override
  ConsumerState<_PhoneSheet> createState() => _PhoneSheetState();
}

class _PhoneSheetState extends ConsumerState<_PhoneSheet> with FbSending {
  /// Null for myself.
  late final Member? _other = widget.member?.id == ref.read(meProvider)?.id
      ? null
      : widget.member;
  late final PhoneNumber? _before = switch (_other) {
    null => ref.read(myPhoneProvider),
    Member(:final phone?) => PhoneNumber.parse(phone),
    _ => null,
  };
  late final _typed = TextEditingController(text: _before?.toString());
  final _focus = FocusNode();
  PhoneProblem? _wrong;

  /// Looked odd when the button was pressed. Pressed again it is meant.
  PhoneNumber? _odd;

  @override
  void initState() {
    super.initState();
    _typed.addListener(() {
      if (_wrong != null) setState(() => _wrong = null);
    });
  }

  @override
  void dispose() {
    _typed.dispose();
    _focus.dispose();
    super.dispose();
  }

  Future<void> _save(String? countryCode) async {
    final typed = _typed.text.trim();
    final phone = PhoneNumber.read(typed, countryCode: countryCode);
    if (phone == null && typed.isNotEmpty) {
      setState(
        () => _wrong = PhoneNumber.problemOf(typed, countryCode: countryCode),
      );
      return _focus.requestFocus();
    }
    if (phone != null && phone.seemsWrong && phone != _odd) {
      // The line below the field asks to look again as soon as nobody types.
      _odd = phone;
      return _focus.unfocus();
    }
    if (phone == _before) return Navigator.of(context).pop();
    final isSaved = await send(() => _tell({'phone': phone?.dialled}));
    if (isSaved && mounted) Navigator.of(context).pop();
  }

  Future<void> _tell(Json change) async {
    final other = _other;
    if (other == null) {
      // What I say about myself counts in all my families.
      await ref.read(sessionProvider.notifier).updateMe(change);
    } else {
      await ref
          .read(apiProvider)
          .sendNow(
            'PATCH',
            '${ref.read(familyPathProvider)}/members/${other.id}',
            body: change,
          );
    }
    if (ref.read(activeFamilyProvider) != null) {
      await ref.read(familyProvider.notifier).refresh();
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final code = ref.watch(
      phoneCodeProvider(_other?.id ?? ref.watch(meProvider)?.id ?? ''),
    );
    return FbSheet(
      title: l10n.phoneTitle(
        whose: _other == null ? 'mine' : 'theirs',
        name: context.format.isolate(_other?.name ?? ''),
      ),
      face: switch (_other) {
        null => null,
        final other => MemberAvatar(
          other,
          size: FbHead.faceSize,
          showState: false,
        ),
      },
      actions: [
        if (problem case final problem?) FbProblem(problem),
        ValueListenableBuilder(
          valueListenable: _typed,
          builder: (context, typed, _) => FbButton(
            l10n.coreSave,
            busy: isSending,
            onPressed: typed.text.trim().isEmpty && _before == null
                ? null
                : () => _save(code),
          ),
        ),
      ],
      children: [
        Padding(
          padding: FbSpace.page,
          child: FbPhoneField(
            controller: _typed,
            focusNode: _focus,
            countryCode: code,
            problem: _wrong,
            autofocus: true,
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _save(code),
          ),
        ),
      ],
    );
  }
}
