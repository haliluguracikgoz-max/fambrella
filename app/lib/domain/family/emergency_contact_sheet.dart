import 'dart:async';

import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/services.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/family/emergency_contacts.dart';
import 'package:fambrella/domain/family/family.dart';
import 'package:fambrella/domain/family/phone_code.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

/// Adds somebody who is called in an emergency of [memberId], or changes [contact]. The
/// sheet saves by itself and closes when the server has it. With [explains] it says what
/// these people are for, because the page behind it does not.
Future<void> showEmergencyContactSheet(
  BuildContext context,
  String memberId, {
  EmergencyContact? contact,
  bool explains = false,
}) => showFbSheet<void>(
  context,
  builder: (_) => _ContactSheet(memberId, contact, explains: explains),
);

class _ContactSheet extends ConsumerStatefulWidget {
  const _ContactSheet(this.memberId, this.contact, {required this.explains});

  final String memberId;
  final EmergencyContact? contact;
  final bool explains;

  @override
  ConsumerState<_ContactSheet> createState() => _ContactSheetState();
}

class _ContactSheetState extends ConsumerState<_ContactSheet> {
  late final _name = TextEditingController(text: widget.contact?.name);
  late final _phone = TextEditingController(
    text: switch (widget.contact) {
      final contact? => '${PhoneNumber.parse(contact.phone)}',
      null => null,
    },
  );
  late final _relation = TextEditingController(text: widget.contact?.relation);
  final _phoneFocus = FocusNode();
  final _relationFocus = FocusNode();

  /// Sent twice it is one person.
  late final _id = widget.contact?.id ?? const Uuid().v4();
  PhoneProblem? _problem;

  /// Looked odd when the button was pressed. Pressed again it is meant.
  PhoneNumber? _odd;
  ApiError? _error;
  bool _isBusy = false;

  @override
  void initState() {
    super.initState();
    _phone.addListener(_forgetProblem);
  }

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _relation.dispose();
    _phoneFocus.dispose();
    _relationFocus.dispose();
    super.dispose();
  }

  void _forgetProblem() {
    if (_problem != null) setState(() => _problem = null);
  }

  bool get _isReady =>
      _name.text.trim().isNotEmpty && _phone.text.trim().isNotEmpty;

  /// False for a land line and a number that was refused: the line below the field says
  /// so, and nothing else on the sheet may promise an SMS.
  bool get _mayGetSms =>
      _problem == null &&
      !(PhoneNumber.read(
            _phone.text,
            countryCode: ref.read(phoneCodeProvider(widget.memberId)),
          )?.getsNoSms ??
          false);

  Future<void> _save() async {
    final code = ref.read(phoneCodeProvider(widget.memberId));
    final phone = PhoneNumber.read(_phone.text, countryCode: code);
    if (phone == null) {
      setState(
        () => _problem = PhoneNumber.problemOf(_phone.text, countryCode: code),
      );
      _phoneFocus.requestFocus();
      return;
    }
    if (phone.seemsWrong && phone != _odd) {
      _odd = phone;
      FocusScope.of(context).unfocus();
      return;
    }
    final relation = _relation.text.trim();
    final contact = EmergencyContact(
      id: _id,
      name: _name.text.trim(),
      phone: phone.dialled,
      relation: relation.isEmpty ? null : relation,
    );
    await _send(
      (contacts) => contacts.any((other) => other.id == _id)
          ? [
              for (final other in contacts)
                if (other.id == _id) contact else other,
            ]
          : [...contacts, contact],
    );
  }

  Future<void> _remove() async {
    final l10n = context.l10n;
    final sure = await confirmFb(
      context,
      title: l10n.contactRemoveAsk(
        name: context.format.isolate(widget.contact!.name),
      ),
      message: l10n.contactRemoveMeans,
      action: l10n.contactRemove,
      destructive: true,
    );
    if (!sure || !mounted) return;
    await _send(
      (contacts) => [
        for (final other in contacts)
          if (other.id != _id) other,
      ],
    );
  }

  /// The whole list goes to the server, so it starts from the newest one: another phone
  /// may have added somebody since.
  Future<void> _send(
    List<EmergencyContact> Function(List<EmergencyContact> now) change,
  ) async {
    setState(() {
      _isBusy = true;
      _error = null;
    });
    final api = ref.read(apiProvider);
    final shown = ref.read(emergencyContactsProvider(widget.memberId).notifier);
    final path =
        '${ref.read(familyPathProvider)}/members/${widget.memberId}'
        '/emergency-contacts';
    try {
      final now = readList(await api.get(path), EmergencyContact.fromJson);
      final next = change(now);
      await api.put(path, listToJson(next.map((contact) => contact.toJson())));
      unawaited(shown.refresh());
      if (mounted) Navigator.of(context).pop();
    } on ApiError catch (error) {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _error = error;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final c = context.colors;
    final t = context.type;
    final contact = widget.contact;
    final error = _error;
    // Keeps the list alive while the sheet is open.
    ref.listen(emergencyContactsProvider(widget.memberId), (_, _) {});
    return FbSheet(
      title: contact == null ? l10n.contactNew : format.isolate(contact.name),
      actions: [
        if (error != null)
          Semantics(
            liveRegion: true,
            child: Text(error.text(l10n), style: t.caption.tinted(c.sosText)),
          ),
        ListenableBuilder(
          listenable: Listenable.merge([_name, _phone]),
          builder: (_, _) => FbButton(
            contact == null ? l10n.contactAdd : l10n.coreSave,
            busy: _isBusy,
            onPressed: _isReady ? () => unawaited(_save()) : null,
          ),
        ),
        if (contact != null)
          FbButton.destructive(
            l10n.contactRemove,
            expand: true,
            onPressed: _isBusy ? null : () => unawaited(_remove()),
          ),
      ],
      children: [
        Padding(
          padding: FbSpace.page.copyWith(top: 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 12,
            children: [
              FbTextField(
                controller: _name,
                hint: l10n.contactName,
                spokenLabel: l10n.contactName,
                autofocus: contact == null,
                maxLength: 60,
                textCapitalization: TextCapitalization.words,
                textInputAction: TextInputAction.next,
                onSubmitted: (_) => _phoneFocus.requestFocus(),
              ),
              FbPhoneField(
                controller: _phone,
                focusNode: _phoneFocus,
                countryCode: ref.watch(phoneCodeProvider(widget.memberId)),
                problem: _problem,
                textInputAction: TextInputAction.next,
                onSubmitted: (_) => _relationFocus.requestFocus(),
              ),
              FbTextField(
                controller: _relation,
                focusNode: _relationFocus,
                hint: l10n.contactRelation,
                spokenLabel: l10n.contactRelation,
                maxLength: 40,
              ),
              ListenableBuilder(
                listenable: Listenable.merge([_name, _phone]),
                builder: (_, _) {
                  final name = _name.text.trim();
                  final lines = [
                    if (widget.explains && _mayGetSms) l10n.contactWhat,
                    if (contact == null)
                      name.isEmpty
                          ? l10n.contactTellThem
                          : l10n.contactTell(name: format.isolate(name)),
                  ];
                  return lines.isEmpty
                      ? const SizedBox.shrink()
                      : Text(
                          lines.join('\n'),
                          style: t.caption.tinted(c.inkSoft),
                        );
                },
              ),
            ],
          ),
        ),
      ],
    );
  }
}
