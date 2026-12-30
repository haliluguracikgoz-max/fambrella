import 'package:fambrella/modules/modules.dart';

/// What Google Play sells, at its own prices.
final offersProvider = FutureProvider.autoDispose<List<PlusOffer>>(
  (ref) => ref.watch(shopProvider).offers(),
);

/// Digits, with whatever a country puts between them.
final _number = RegExp(r'\d(?:[\d.,’ \u00a0\u202f]*\d)?');
final _decimals = RegExp(r'([.,])(\d{1,2})$');

/// What a year costs in a month, written as the shop writes the year: "₺33,33" for
/// "₺399,99". Null when the shop writes in a way we cannot follow.
String? perMonth(PlusOffer yearly) {
  final number = _number.firstMatch(yearly.price);
  if (number == null) return null;
  final written = number[0]!;
  final decimals = _decimals.firstMatch(written);
  final month = (yearly.amount / 12).toStringAsFixed(decimals?[2]!.length ?? 0);

  final [whole, ...rest] = month.split('.');
  final between = RegExp(
    r'\D',
  ).firstMatch(written.substring(0, decimals?.start ?? written.length))?[0];
  final grouped = whole.replaceAllMapped(
    RegExp(r'\B(?=(\d{3})+$)'),
    (_) => between ?? '',
  );
  return yearly.price.replaceRange(
    number.start,
    number.end,
    [grouped, ...rest].join(decimals?[1] ?? ''),
  );
}
