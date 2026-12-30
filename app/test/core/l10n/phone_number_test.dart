import 'package:fambrella/core/l10n/phone_number.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  String? dialled(String typed, [String? code = '90']) =>
      PhoneNumber.read(typed, countryCode: code)?.dialled;
  PhoneProblem? problem(String typed, [String? code = '90']) =>
      PhoneNumber.problemOf(typed, countryCode: code);

  group('a number typed at home', () {
    test('is the same for whoever dials it from abroad', () {
      for (final typed in [
        '0555 000 00 01',
        '555 000 00 01',
        '(0555) 000-00-01',
        '+90 555 000 00 01',
        '+90 (0)555 000 00 01',
        '0090 555 000 00 01',
        '90 555 000 00 01',
        'Tel: +90 555 000 00 01',
        '٠٥٥٥ ٠٠٠ ٠٠ ٠١',
        '\u200e+90 555 000 00 01',
      ]) {
        expect(dialled(typed), '+905550000001', reason: typed);
      }
    });

    test('loses what stands in front only at home', () {
      expect(dialled('0151 23456789', '49'), '+4915123456789');
      expect(dialled('07700 900123', '44'), '+447700900123');
      expect(dialled('(555) 010-0001', '1'), '+15550100001');
      expect(dialled('1 555 010 0001', '1'), '+15550100001');
      expect(dialled('011 90 555 000 00 01', '1'), '+905550000001');
      expect(dialled('8 912 345-67-89', '7'), '+79123456789');
      expect(dialled('812 345-67-89', '7'), '+78123456789');
      expect(dialled('06 20 123 4567', '36'), '+36201234567');
    });

    test('keeps a zero that belongs to it', () {
      expect(dialled('06 1234 5678', '39'), '+390612345678');
      expect(dialled('07 01 02 03 04', '225'), '+2250701020304');
    });

    test('that begins like the code of the country stays whole', () {
      expect(dialled('391 234 5678', '39'), '+393912345678');
      expect(dialled('905 123 45 67', '90'), '+909051234567');
    });
  });

  group('is never refused because it looks odd:', () {
    test('a digit too few or too many is only said', () {
      final short = PhoneNumber.read('0555 000 00 0', countryCode: '90')!;
      expect(short.dialled, '+90555000000');
      expect(short.seemsWrong, isTrue);
      expect(PhoneNumber.parse('+9055500000012').seemsWrong, isTrue);
      expect(PhoneNumber.parse('+905550000001').seemsWrong, isFalse);
    });

    test('of a country whose numbers differ nothing is said', () {
      expect(PhoneNumber.parse('+49301234').seemsWrong, isFalse);
      expect(PhoneNumber.parse('+6834002').seemsWrong, isFalse);
    });
  });

  group('is no number of a person:', () {
    test('112, 155 and 911', () {
      for (final service in ['112', '155', '911', '1 1 2']) {
        expect(problem(service), PhoneProblem.short, reason: service);
        expect(problem(service, null), PhoneProblem.short, reason: service);
      }
    });

    test('nothing at all, or words', () {
      expect(problem(''), PhoneProblem.empty);
      expect(problem('yok'), PhoneProblem.empty);
    });

    test('what cannot be dialled anywhere', () {
      expect(problem('+90 5'), PhoneProblem.tooFew);
      expect(problem('0555 000 00 01 555 000 00 01'), PhoneProblem.tooMany);
    });

    test('one whose country nobody knows', () {
      expect(problem('0555 000 00 01', null), PhoneProblem.noCountry);
      expect(problem('+0 555 000 00 01'), PhoneProblem.noCountry);
      expect(dialled('+90 555 000 00 01', null), '+905550000001');
      expect(dialled('0049 151 23456789', null), '+4915123456789');
    });
  });

  test('a land line gets no SMS, where the plan of the country says so', () {
    bool isLandLine(String number) => PhoneNumber.parse(number).getsNoSms;
    expect(isLandLine('+902120000000'), isTrue);
    expect(isLandLine('+905550000001'), isFalse);
    expect(isLandLine('+493012345678'), isTrue);
    expect(isLandLine('+4915123456789'), isFalse);
    // American numbers do not tell.
    expect(isLandLine('+15550100001'), isFalse);
    // Half typed it says nothing.
    expect(isLandLine('+90212'), isFalse);
  });

  test('is written in groups that one can read out', () {
    String written(String number) => '${PhoneNumber.parse(number)}';
    expect(written('+905550000001'), '+90 555 000 00 01');
    expect(written('+15550100001'), '+1 555 010 0001');
    expect(written('+4915123456789'), '+49 151 234 567 89');
    expect(written('+97150123456'), '+971 501 234 56');
    expect(written('+6834002'), '+683 4002');
  });

  test('the country of a phone is known by its region', () {
    expect(countryCodeOf('TR'), '90');
    expect(countryCodeOf('de'), '49');
    expect(countryCodeOf('CY'), '357');
    expect(countryCodeOf('XX'), isNull);
    expect(countryCodeOf(null), isNull);
  });
}
