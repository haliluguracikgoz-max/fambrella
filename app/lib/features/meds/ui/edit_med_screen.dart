import 'dart:async';

import 'package:fambrella/domain/meds/meds.dart';
import 'package:fambrella/features/meds/data/med_edits.dart';
import 'package:fambrella/features/meds/data/suggested_times.dart';
import 'package:fambrella/features/meds/ui/amount_sheet.dart';
import 'package:fambrella/features/meds/ui/amounts.dart';
import 'package:fambrella/features/meds/ui/box_sheet.dart';
import 'package:fambrella/features/meds/ui/days_sheet.dart';
import 'package:fambrella/features/meds/ui/hearers_row.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:uuid/uuid.dart';

/// A new medicine, or one that is changed: a name and a time are enough.
class EditMedScreen extends ConsumerStatefulWidget {
  /// A new one, for [of] or for the person who uses this phone.
  const EditMedScreen.add({String? of, super.key}) : _of = of, _medId = null;
  const EditMedScreen.change(String medId, {super.key})
    : _medId = medId,
      _of = null;

  final String? _of;
  final String? _medId;

  @override
  ConsumerState<EditMedScreen> createState() => _EditMedScreenState();
}

class _EditMedScreenState extends ConsumerState<EditMedScreen> {
  /// One's own medicines are kept only after a yes. For somebody else their own phone
  /// asks.
  bool get _needsYes => widget._of == null && widget._medId == null;

  @override
  void initState() {
    super.initState();
    if (!_needsYes) return;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) return;
      // check:ignore this page has opened just now
      final agreed = await ensureHealthConsent(context);
      if (mounted && !agreed) fbGoBack(context);
    });
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(userProvider);
    if (_needsYes && !(user?.agreesTo(ConsentKind.health) ?? false)) {
      return const FbPage(body: SizedBox.shrink());
    }
    final value = ref.watch(familyMedsProvider);
    final all = value.hasError ? null : value.valueOrNull?.value;
    if (all == null) {
      return FbPage(
        body: FbData(
          value: value,
          onRetry: () => unawaited(refreshMeds(ref)),
          skeleton: const FbSkeletonRows(count: 3, avatar: false),
          builder: (_, _) => const SizedBox.shrink(),
        ),
      );
    }
    final medId = widget._medId;
    final med = medId == null ? null : all.med(medId);
    final person = all.family.member(
      med?.memberId ?? widget._of ?? all.family.myId,
    );
    if (person == null ||
        !person.isActive ||
        !all.family.canEdit(person, Editable.meds) ||
        (medId != null && med == null)) {
      return const FbPage(body: FbGone());
    }
    return _Editor(
      med: med,
      meds: all.of(person.id),
      person: person,
      family: all.family,
    );
  }
}

class _Editor extends ConsumerStatefulWidget {
  const _Editor({
    required this.med,
    required this.meds,
    required this.person,
    required this.family,
  });

  /// Null for a new one.
  final Med? med;

  /// What the person takes already.
  final PersonMeds meds;
  final Member person;
  final FamilyState family;

  @override
  ConsumerState<_Editor> createState() => _EditorState();
}

class _EditorState extends ConsumerState<_Editor> {
  /// The same one when the answer to the first request got lost.
  final _newId = const Uuid().v4();

  /// As it was when the page opened. A new box counts at once and moves on with it.
  late Med? _saved = widget.med;
  late final _name = TextEditingController(text: _saved?.name);
  late List<TimeOfDay> _times = [...?_saved?.times];

  /// Stays as it is while somebody chooses. A time from the wheels is added.
  late final List<TimeOfDay> _offered = offeredTimes([
    for (final med in widget.meds.meds) ...med.times,
  ], own: _times);
  Amount? _newAmount;
  late String? _note = _saved?.note;
  late MedDates _dates = MedDates(
    _saved?.days ?? const EveryDay(),
    start: _saved?.startDate,
    end: _saved?.endDate,
  );
  late MedStock? _stock = _saved?.stock;
  bool _isBusy = false;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  static const _mostTimes = 12;

  /// Until somebody changes it, what was written stays as it is.
  Amount get _amount =>
      _newAmount ??
      switch (_saved?.dose) {
        final dose? => Amount.parse(dose),
        null => const Amount(1, AmountKind.tablet),
      };
  String get _dose => _newAmount == null && _saved != null
      ? _saved!.dose
      : _amount.text(context.format);

  bool get _isReady => _name.text.trim().isNotEmpty && _times.isNotEmpty;

  Med get _draft => Med(
    id: _saved?.id ?? _newId,
    memberId: widget.person.id,
    name: _name.text.trim(),
    dose: _dose,
    times: [..._times]..sort((a, b) => a.compareTo(b)),
    days: _dates.days,
    startDate: _dates.start ?? widget.meds.today,
    endDate: _dates.end,
    note: _note,
    stock: _stock,
  );

  MedEdits get _edits => ref.read(medEditsProvider);

  Future<void> _otherTime() async {
    final time = await showFbTimePicker(
      context,
      title: context.l10n.medsOtherTime,
      initial: const TimeOfDay(hour: 12, minute: 0),
    );
    if (time == null) return;
    setState(() {
      if (!_offered.contains(time)) _offered.add(time);
      if (!_times.contains(time)) _times = [..._times, time];
    });
  }

  Future<void> _changeAmount() async {
    FocusScope.of(context).unfocus();
    final result = await showAmountSheet(context, amount: _amount, note: _note);
    if (result == null) return;
    final (amount, note) = result;
    setState(() {
      _note = note;
      if (amount == _amount) return;
      _newAmount = amount;
      if (_stock case final stock?) {
        _stock = stock.withPerDose(amount.n);
      }
    });
  }

  Future<void> _changeDays() async {
    FocusScope.of(context).unfocus();
    final dates = await showDaysSheet(
      context,
      dates: _dates,
      today: widget.meds.today,
    );
    if (dates != null) setState(() => _dates = dates);
  }

  Future<void> _changeBox() async {
    FocusScope.of(context).unfocus();
    final change = await showBoxSheet(
      context,
      stock: _stock,
      amount: _amount,
      canRefill: _saved?.stock != null,
    );
    switch (change) {
      case null:
        return;
      case BoxCounted(:final left):
        setState(
          () => _stock =
              _stock?.withLeft(left) ??
              MedStock(left: left, perDose: _amount.n),
        );
      case BoxNotCounted():
        setState(() => _stock = null);
      case BoxRefilled(:final added):
        // Counts at once, because it has happened already.
        await _send(() async {
          final med = await _edits.refill(_saved!.id, added);
          setState(() {
            _stock = med.stock;
            _saved = med;
          });
        });
    }
  }

  Future<void> _save() => _send(() async {
    final saved = _saved;
    if (saved == null) {
      await _edits.add(_draft, startsToday: _dates.start == null);
    } else {
      await _edits.change(saved, _draft);
    }
    if (mounted) fbGoBack(context);
  });

  Future<void> _end() => _send(() async {
    final l10n = context.l10n;
    final edits = _edits;
    final med = _saved!;
    await edits.end(med);
    if (!mounted) return;
    showFbToast(
      context,
      l10n.medsEnded(name: med.name),
      actionLabel: l10n.medsUndo,
      onAction: () => unawaited(quietly(() => edits.resume(med))),
    );
    fbGoBack(context);
  });

  Future<void> _delete() => _send(() async {
    final med = _saved!;
    await _edits.delete(med);
    if (!mounted) return;
    showFbToast(context, context.l10n.medsDeleted(name: med.name));
    fbGoBack(context);
  });

  Future<void> _send(Future<void> Function() work) async {
    setState(() => _isBusy = true);
    try {
      await work();
    } on ApiError catch (error) {
      if (!mounted) return;
      if (error.details['consent'] == 'health' && context.isInFront) {
        // Taken back on another phone since.
        final agreed = await context.push<bool>(Links.healthConsent);
        if (mounted && (agreed ?? false)) await _send(work);
      } else {
        showFbToast(context, error.text(context.l10n));
      }
    } finally {
      if (mounted) setState(() => _isBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final c = context.colors;
    final words = MedsWords.of(context);
    final saved = _saved;
    final stock = _stock;
    final lasts = stock == null ? null : _lasts(words, stock);
    final dates = _dates;
    final person = widget.person;
    final isOff = person.hearsNothing;
    final isWaiting = saved?.isWaiting ?? false;
    return FbPage(
      bottom: FbButton(
        saved == null ? l10n.medsAddThis : l10n.coreSave,
        busy: _isBusy,
        onPressed: _isReady ? () => unawaited(_save()) : null,
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: FbSpace.page.copyWith(top: 4, bottom: 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TitleField(
                  controller: _name,
                  hint: l10n.medsNameHint,
                  maxLength: 80,
                  autofocus: saved == null,
                  onChanged: (_) => setState(() {}),
                ),
                if (!widget.family.isMe(widget.person)) ...[
                  const SizedBox(height: 4),
                  Text(
                    l10n.medsFor(name: person.name),
                    style: context.type.body.tinted(c.inkSoft),
                  ),
                ],
              ],
            ),
          ),
          Padding(
            padding: FbSpace.page,
            child: FbChips(
              children: [
                for (final time in _offered)
                  FbChip(
                    label: _timeName(l10n, words, time),
                    selected: _times.contains(time),
                    onTap: () => setState(
                      () => _times = _times.contains(time)
                          ? [
                              for (final other in _times)
                                if (other != time) other,
                            ]
                          : [..._times, time],
                    ),
                  ),
                if (_times.length < _mostTimes)
                  FbChip(
                    label: l10n.medsOtherTime,
                    onTap: () => unawaited(_otherTime()),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 24),
          FbGroup(
            children: [
              FbRow(
                icon: FbIcons.pill,
                title: words.amount(_dose, _note),
                onTap: () => unawaited(_changeAmount()),
              ),
              FbRow(
                icon: FbIcons.calendarBlank,
                title: words.days(dates.days),
                subtitle: words.dates(
                  start: dates.start,
                  end: dates.end,
                  today: widget.meds.today,
                ),
                onTap: () => unawaited(_changeDays()),
              ),
              _BoxRow(
                title: stock == null
                    ? l10n.medsBoxAsk
                    : l10n.medsInBox(
                        amount: _amount
                            .withCount(stock.left)
                            .text(context.format),
                      ),
                subtitle: lasts?.$1,
                isLow: lasts?.isLow ?? false,
                isEmpty: stock == null,
                onTap: () => unawaited(_changeBox()),
              ),
              // Until the person has agreed nobody hears anything.
              if (!isWaiting && !isOff) HearersRow(widget.family, person),
            ],
          ),
          if (isOff) ...[
            const SizedBox(height: 12),
            AppOffRow(person, title: l10n.medsStopped),
          ],
          if (saved != null) ...[
            const SizedBox(height: 12),
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: isWaiting
                  ? FbButton.destructive(
                      l10n.medsDelete,
                      onPressed: _isBusy ? null : () => unawaited(_delete()),
                    )
                  : FbButton.quiet(
                      l10n.medsEnd,
                      onPressed: _isBusy ? null : () => unawaited(_end()),
                    ),
            ),
          ],
        ],
      ),
    );
  }

  /// Without a time nobody knows how long a box lasts. The last day stands in the line
  /// above.
  (String, {bool isLow})? _lasts(MedsWords words, MedStock stock) =>
      _times.isEmpty
      ? null
      : widget.meds.daysLeft(_draft) == null
      ? (context.l10n.medsLastsToTheEnd, isLow: false)
      : words.lasts(widget.meds, _draft);

  static String _timeName(L10n l10n, MedsWords words, TimeOfDay time) {
    final clock = words.clock(time);
    return switch (time) {
      UsualTimes.morning => l10n.medsMorning(time: clock),
      UsualTimes.noon => l10n.medsNoon(time: clock),
      UsualTimes.evening => l10n.medsEvening(time: clock),
      _ => clock,
    };
  }
}

/// The question is quiet until somebody has counted.
class _BoxRow extends StatelessWidget {
  const _BoxRow({
    required this.title,
    required this.subtitle,
    required this.isLow,
    required this.isEmpty,
    required this.onTap,
  });

  final String title;
  final String? subtitle;
  final bool isLow;
  final bool isEmpty;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => FbRow(
    icon: FbIcons.package,
    title: title,
    titleColor: isEmpty ? context.colors.inkSoft : null,
    subtitle: subtitle,
    subtitleColor: isLow ? context.colors.warn : null,
    onTap: onTap,
  );
}

/// The title of the page, typed where the title stands and in its size.
class TitleField extends StatelessWidget {
  const TitleField({
    required this.controller,
    required this.hint,
    required this.maxLength,
    required this.onChanged,
    this.autofocus = false,
    super.key,
  });

  final TextEditingController controller;
  final String hint;
  final int maxLength;
  final ValueChanged<String> onChanged;
  final bool autofocus;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final style = context.type.title;
    return TextField(
      controller: controller,
      onChanged: onChanged,
      autofocus: autofocus,
      // Long names go on in the next line, but nobody types one.
      maxLines: null,
      keyboardType: TextInputType.text,
      textInputAction: TextInputAction.done,
      textCapitalization: TextCapitalization.sentences,
      inputFormatters: [
        FilteringTextInputFormatter.singleLineFormatter,
        LengthLimitingTextInputFormatter(maxLength),
      ],
      style: style,
      cursorColor: c.rain,
      cursorWidth: 2,
      cursorHeight: 28 * context.textScale,
      decoration: InputDecoration.collapsed(
        hintText: hint,
        hintStyle: style.tinted(c.inkSoft),
      ),
    );
  }
}
