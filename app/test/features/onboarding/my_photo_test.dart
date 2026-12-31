import 'dart:convert';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:fambrella/modules/my_photo.dart';
import 'package:flutter/material.dart';
import 'package:image/image.dart' as img;

import '../../support/app.dart';
import 'newcomer.dart';

/// Lying on its side, as phones store it: upright it is red above and blue below.
/// The camera has written its name and the place into the file.
Uint8List cameraPhoto({int width = 400, int height = 300}) {
  final photo = img.Image(width: width, height: height);
  img.fill(photo, color: img.ColorRgb8(210, 40, 40));
  img.fillRect(
    photo,
    x1: width ~/ 2,
    y1: 0,
    x2: width - 1,
    y2: height - 1,
    color: img.ColorRgb8(40, 60, 210),
  );
  photo.exif.imageIfd
    ..make = 'ExampleCam'
    ..orientation = 6;
  photo.exif.gpsIfd.setGpsLocation(latitude: 41.0082, longitude: 28.9784);
  return img.encodeJpg(photo);
}

/// Pictures are read and written by the engine, outside of the time of a test.
Future<void> really(WidgetTester tester) async {
  for (var i = 0; i < 12; i++) {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 40)),
    );
    await tester.pump(const Duration(milliseconds: 100));
  }
}

bool isRed(img.Pixel p) => p.r > 180 && p.b < 80;
bool isBlue(img.Pixel p) => p.b > 180 && p.r < 80;

void main() {
  testWidgets('nothing of the camera stays in the photo', (tester) async {
    await tester.runAsync(() async {
      final taken = cameraPhoto();
      expect(latin1.decode(taken), contains('ExampleCam'));
      expect(img.decodeJpg(taken)!.exif.gpsIfd.isEmpty, isFalse);

      final codec = await ui.instantiateImageCodec(taken);
      final photo = (await codec.getNextFrame()).image;
      expect((photo.width, photo.height), (300, 400), reason: 'upright');

      // The square in the middle.
      final small = await smallPhoto(
        photo,
        const Rect.fromLTWH(0, 50, 300, 300),
      );
      final text = latin1.decode(small);
      expect(text, isNot(contains('Exif')));
      expect(text, isNot(contains('ExampleCam')));
      final result = img.decodeJpg(small)!;
      expect(result.exif.isEmpty, isTrue);
      expect((result.width, result.height), (512, 512));
      expect(isRed(result.getPixel(256, 60)), isTrue);
      expect(isBlue(result.getPixel(256, 450)), isTrue);
      expect(small.length, lessThan(200 * 1024));
    });
  });

  group('one\'s own photo', () {
    late Newcomer server;

    Future<void> openName(WidgetTester tester, TestApp app) async {
      server = Newcomer(app, name: 'Ayşe');
      await app.settings.set('user.answered', '');
      app.server
        ..on('PUT /me/photo', (request) {
          server.user = {
            ...server.user,
            'avatar': {'photoUrl': '/v1/media/1'},
          };
          return meJson(user: server.user, memberships: const []);
        })
        ..on('DELETE /me/photo', (request) {
          server.user = {
            ...server.user,
            'avatar': {'photoUrl': null},
          };
          return null;
        });
      await app.open(tester, path: '/start/name');
      await tester.pumpAndSettle();
    }

    Finder camera() => find.byIcon(FbIcons.camera);

    testApp('is taken, placed and sent', (tester, app) async {
      app.phone.photo = cameraPhoto();
      await openName(tester, app);
      await tester.tap(camera());
      await tester.pumpAndSettle();
      expect(find.text(app.l10n.corePhotoRemove), findsNothing);
      await app.press(tester, app.l10n.corePhotoTake);
      await really(tester);
      expect(find.text(app.l10n.corePhotoPlace), findsOne);

      await tester.drag(find.byType(InteractiveViewer), const Offset(0, 400));
      await tester.tap(find.text(app.l10n.corePhotoUse));
      await really(tester);
      final sent = app.server.called('PUT /me/photo').single;
      expect((sent.body! as Json)['files'], 1);
      expect(find.text(app.l10n.corePhotoPlace), findsNothing);
      expect(app.read(userProvider)!.photoUrl, '/v1/media/1');
      expect(app.path, '/start/name');
    });

    testApp('waits on its page when it cannot be sent', (tester, app) async {
      app.phone.photo = cameraPhoto();
      await openName(tester, app);
      await tester.tap(camera());
      await tester.pumpAndSettle();
      await app.press(tester, app.l10n.corePhotoPick);
      await really(tester);
      app.setOnline(false);
      await tester.tap(find.text(app.l10n.corePhotoUse));
      await really(tester);
      expect(find.text(app.l10n.corePhotoPlace), findsOne);
      expect(find.text(app.l10n.coreOfflineTitle), findsOne);

      app.setOnline(true);
      await tester.tap(find.text(app.l10n.corePhotoUse));
      await really(tester);
      expect(find.text(app.l10n.corePhotoPlace), findsNothing);
      expect(app.read(userProvider)!.photoUrl, isNotNull);
    });

    testApp('can be taken away again', (tester, app) async {
      await openName(tester, app);
      server.user = {
        ...server.user,
        'avatar': {'photoUrl': '/v1/media/1'},
      };
      await app.wait(tester, app.read(sessionProvider.notifier).reload());
      await tester.pumpAndSettle();
      await tester.tap(camera());
      await tester.pumpAndSettle();
      await app.press(tester, app.l10n.corePhotoRemove);
      expect(app.server.called('DELETE /me/photo'), hasLength(1));
      expect(app.read(userProvider)!.photoUrl, isNull);
    });

    testApp('changes nothing when somebody goes back', (tester, app) async {
      await openName(tester, app);
      await tester.tap(camera());
      await tester.pumpAndSettle();
      await app.press(tester, app.l10n.corePhotoPick);
      await really(tester);
      expect(find.text(app.l10n.corePhotoPlace), findsNothing);
      expect(app.server.called('PUT /me/photo'), isEmpty);
    });

    testApp('says so when the file is no picture', (tester, app) async {
      app.phone.photo = Uint8List.fromList(utf8.encode('not a picture'));
      await openName(tester, app);
      await tester.tap(camera());
      await tester.pumpAndSettle();
      await app.press(tester, app.l10n.corePhotoPick);
      await really(tester);
      expect(find.text(app.l10n.corePhotoBroken), findsOne);
      await tester.pumpAndSettle();
    });
  });
}
