import 'package:fambrella/features/auth/data/address.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('what can be an address', () {
    for (final good in [
      'ayse@example.com',
      ' ayse@example.com ',
      'ayse.yilmaz+aile@posta.example.com.tr',
      'A_1@EXAMPLE.ORG',
    ]) {
      expect(isAddress(good), isTrue, reason: good);
    }
    for (final bad in [
      '',
      'ayse',
      'ayse@',
      '@example.com',
      'ayse@example',
      'ayse@example.c',
      'ayse @example.com',
      'ayse@example,com',
      'ayse@example..com',
      'ayse@@example.com',
    ]) {
      expect(isAddress(bad), isFalse, reason: bad);
    }
  });

  test('typos get a better address', () {
    for (final (typed, meant) in [
      ('ayse@gmial.com', 'ayse@gmail.com'),
      ('ayse@gmal.com', 'ayse@gmail.com'),
      ('ayse@gmail.con', 'ayse@gmail.com'),
      ('ayse@gmail.co', 'ayse@gmail.com'),
      ('ayse@gmaul.con', 'ayse@gmail.com'),
      ('ayse@gmailcom', 'ayse@gmail.com'),
      ('ayse@gmail', 'ayse@gmail.com'),
      ('ayse@gmail,com', 'ayse@gmail.com'),
      ('ayse@gmail..com', 'ayse@gmail.com'),
      ('ayse@gmail.com.', 'ayse@gmail.com'),
      ('ayse@gmail.com.tr', 'ayse@gmail.com'),
      ('ayse@gmail.de', 'ayse@gmail.com'),
      ('ayse@gmaıl.com', 'ayse@gmail.com'),
      ('AYSE@GMAİL.COM', 'ayse@gmail.com'),
      ('ayşe@gmail.com', 'ayse@gmail.com'),
      ('ayse @gmail.com', 'ayse@gmail.com'),
      ('ayse@hotmial.com', 'ayse@hotmail.com'),
      ('ayse@hotmail.cmo', 'ayse@hotmail.com'),
      ('ayse@homtail.con', 'ayse@hotmail.com'),
      ('ayse@otlook.com', 'ayse@outlook.com'),
      ('ayse@outlok.com', 'ayse@outlook.com'),
      ('ayse@yaho.com', 'ayse@yahoo.com'),
      ('ayse@iclod.com', 'ayse@icloud.com'),
      ('ayse@icloud.com.tr', 'ayse@icloud.com'),
      ('ayse@t-onlin.de', 'ayse@t-online.de'),
      ('ayse@wanado.fr', 'ayse@wanadoo.fr'),
      ('ayse@ornage.fr', 'ayse@orange.fr'),
      ('ayse@example.con', 'ayse@example.com'),
    ]) {
      expect(betterAddress(typed), meant, reason: typed);
    }
  });

  test('a right address is left alone', () {
    for (final right in [
      'ayse@gmail.com',
      'Ayse.Yilmaz@Gmail.com',
      'ayse@mail.com',
      'ayse@email.com',
      'ayse@ymail.com',
      'ayse@hotmail.co.uk',
      'ayse@hotmail.com.tr',
      'ayse@live.com',
      'ayse@gmx.de',
      'ayse@web.de',
      'ayse@me.com',
      'ayse@proton.me',
      'ayse@uol.com.br',
      'ayse@example.com',
      'ayse@example.co',
      'ayse@okul.edu.tr',
      'ayse@global.com',
      'ayse@online.de',
      'ayse@review.fambrella.online',
    ]) {
      expect(betterAddress(right), isNull, reason: right);
    }
  });

  test('nothing is offered for what is not an address yet', () {
    for (final open in ['', 'ayse', 'ayse@', '@gmail.com', 'ayse@g']) {
      expect(betterAddress(open), isNull, reason: open);
    }
  });
}
