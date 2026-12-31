import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/domain/family/invitation.dart';
import 'package:fambrella/domain/family/member.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  setUpAll(FbFormat.prepare);

  Invitation from(String inviter, String family) =>
      Invitation(familyName: family, inviterName: inviter, role: Role.adult);

  test('a name in other letters keeps its place in the sentence', () {
    final arabic = FbFormat(FbLanguage.ar);
    final latin = from('Kate Miller', 'The Millers');
    expect(latin.title(arabic), contains('\u2068Kate\u2069'));
    expect(latin.line(arabic), contains('\u2068The Millers\u2069'));

    final english = FbFormat(FbLanguage.en);
    expect(
      from('ليلى', 'آل سالم').title(english),
      contains('\u2068ليلى\u2069'),
    );
  });

  test('a name in the letters of the language stands as it is', () {
    final arabic = FbFormat(FbLanguage.ar);
    final invitation = from('ليلى سالم', 'آل سالم');
    expect(invitation.title(arabic), 'دعوة من ليلى');
    expect(invitation.line(arabic), startsWith('إلى آل سالم'));
  });
}
