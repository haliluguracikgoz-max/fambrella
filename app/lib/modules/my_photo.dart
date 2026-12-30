import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image/image.dart' as img;
import 'package:image_picker/image_picker.dart';

/// Takes a photo or lets the person pick one. Null when they change their mind.
typedef PhotoSource = Future<Uint8List?> Function({required bool camera});

final photoSourceProvider = Provider<PhotoSource>(
  (_) => ({required camera}) async {
    final file = await ImagePicker().pickImage(
      source: camera ? ImageSource.camera : ImageSource.gallery,
      preferredCameraDevice: CameraDevice.front,
      // Enough to zoom in on a face, and not too much for a small phone.
      maxWidth: 2048,
      maxHeight: 2048,
      requestFullMetadata: false,
    );
    if (file == null) return null;
    final bytes = await file.readAsBytes();
    // Only a copy, but it carries the place.
    await quietly(() => File(file.path).delete());
    return bytes;
  },
);

enum _Way { camera, gallery, remove }

/// Takes, picks or removes the person's own photo. Everything happens above the page
/// that asks, and [userProvider] knows the result.
Future<void> changeMyPhoto(BuildContext context) async {
  final container = ProviderScope.containerOf(context, listen: false);
  final way = await showFbSheet<_Way>(
    context,
    builder: (_) =>
        _WaySheet(hasPhoto: container.read(userProvider)?.photoUrl != null),
  );
  if (way == null) return;
  try {
    if (way == _Way.remove) {
      await container.read(sessionProvider.notifier).removePhoto();
      container.invalidate(familyProvider);
      return;
    }
    final source = container.read(photoSourceProvider);
    final bytes = await source(camera: way == _Way.camera);
    if (bytes == null) return;
    // As the person sees it: the phone turns it the right way up.
    final codec = await ui.instantiateImageCodec(bytes);
    final photo = (await codec.getNextFrame()).image;
    codec.dispose();
    if (!context.mounted) return photo.dispose();
    await Navigator.of(context, rootNavigator: true).push(
      MaterialPageRoute<void>(
        fullscreenDialog: true,
        builder: (_) => PlacePhotoPage(photo),
      ),
    );
  } on ApiError catch (e) {
    if (context.mounted) showFbToast(context, e.text(context.l10n));
  } on Exception {
    // No camera on this phone, or a file that is no picture.
    if (context.mounted) showFbToast(context, context.l10n.corePhotoBroken);
  }
}

class _WaySheet extends StatelessWidget {
  const _WaySheet({required this.hasPhoto});

  final bool hasPhoto;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    Widget row(_Way way, IconData icon, String title, {Color? color}) => FbRow(
      icon: icon,
      title: title,
      titleColor: color,
      chevron: false,
      onTap: () => Navigator.of(context).pop(way),
    );
    return FbSheet(
      title: l10n.corePhotoTitle,
      children: [
        row(_Way.camera, FbIcons.camera, l10n.corePhotoTake),
        row(_Way.gallery, FbIcons.image, l10n.corePhotoPick),
        if (hasPhoto)
          row(
            _Way.remove,
            FbIcons.trash,
            l10n.corePhotoRemove,
            color: context.colors.sosText,
          ),
      ],
    );
  }
}

/// The photo below a ring. What is inside the ring is what the family will see.
class PlacePhotoPage extends ConsumerStatefulWidget {
  const PlacePhotoPage(this.photo, {super.key});

  final ui.Image photo;

  @override
  ConsumerState<PlacePhotoPage> createState() => _PlacePhotoPageState();
}

class _PlacePhotoPageState extends ConsumerState<PlacePhotoPage> {
  final _frame = GlobalKey<_FrameState>();
  bool _busy = false;
  String? _problem;

  @override
  void dispose() {
    widget.photo.dispose();
    super.dispose();
  }

  Future<void> _use() async {
    setState(() {
      _busy = true;
      _problem = null;
    });
    try {
      final jpeg = await smallPhoto(widget.photo, _frame.currentState!.cut);
      await ref.read(sessionProvider.notifier).setPhoto(jpeg);
      ref.invalidate(familyProvider);
      if (mounted) Navigator.of(context).pop();
    } on ApiError catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _problem = e.text(context.l10n);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final c = context.colors;
    final t = context.type;
    final problem = _problem;
    return Scaffold(
      backgroundColor: c.ground,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: FbIconButton(
                  FbIcons.x,
                  label: l10n.coreClose,
                  onPressed: () => Navigator.of(context).pop(),
                ),
              ),
            ),
            Padding(
              padding: FbSpace.page,
              child: Semantics(
                header: true,
                child: FbBalanced(
                  child: Text(l10n.corePhotoPlace, style: t.title),
                ),
              ),
            ),
            const SizedBox(height: FbSpace.x2),
            Padding(
              padding: FbSpace.page,
              child: Text(
                l10n.corePhotoPlaceHow,
                style: t.body.tinted(c.inkSoft),
              ),
            ),
            const SizedBox(height: FbSpace.x4),
            Expanded(
              child: Padding(
                padding: FbSpace.page,
                child: Center(
                  child: LayoutBuilder(
                    builder: (_, room) {
                      final side = math.min(room.maxWidth, room.maxHeight);
                      return ExcludeSemantics(
                        child: IgnorePointer(
                          ignoring: _busy,
                          child: SizedBox.square(
                            dimension: side,
                            child: _Frame(
                              key: _frame,
                              photo: widget.photo,
                              side: side,
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ),
            ),
            if (problem != null)
              Padding(
                padding: FbSpace.page.add(const EdgeInsets.only(top: 12)),
                child: Semantics(
                  liveRegion: true,
                  child: Text(problem, style: t.caption.tinted(c.sosText)),
                ),
              ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 12),
              child: FbButton(l10n.corePhotoUse, busy: _busy, onPressed: _use),
            ),
          ],
        ),
      ),
    );
  }
}

/// Moves with one finger, grows with two, and always fills the ring.
class _Frame extends StatefulWidget {
  const _Frame({required this.photo, required this.side, super.key});

  final ui.Image photo;
  final double side;

  @override
  State<_Frame> createState() => _FrameState();
}

class _FrameState extends State<_Frame> {
  late final _place = TransformationController(_middle);

  /// The photo so large that its shorter side just fills the ring.
  Size get _size {
    final (width, height) = (widget.photo.width, widget.photo.height);
    return Size(width.toDouble(), height.toDouble()) *
        (widget.side / math.min(width, height));
  }

  Matrix4 get _middle => Matrix4.translationValues(
    (widget.side - _size.width) / 2,
    (widget.side - _size.height) / 2,
    0,
  );

  /// What the ring shows, in pixels of the photo.
  Rect get cut {
    final perPoint = widget.photo.width / _size.width;
    final side = widget.side / _place.value.getMaxScaleOnAxis();
    return _place.toScene(Offset.zero) * perPoint &
        Size.square(side * perPoint);
  }

  @override
  void didUpdateWidget(_Frame oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.side != oldWidget.side) _place.value = _middle;
  }

  @override
  void dispose() {
    _place.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Stack(
    fit: StackFit.expand,
    children: [
      InteractiveViewer(
        transformationController: _place,
        constrained: false,
        minScale: 1,
        maxScale: 5,
        child: SizedBox.fromSize(
          size: _size,
          child: RawImage(
            image: widget.photo,
            fit: BoxFit.fill,
            filterQuality: FilterQuality.medium,
          ),
        ),
      ),
      IgnorePointer(child: CustomPaint(painter: _Ring(context.colors))),
    ],
  );
}

/// Lets what will be cut off shine through a little.
class _Ring extends CustomPainter {
  const _Ring(this.colors);

  final FbColors colors;

  @override
  void paint(Canvas canvas, Size size) {
    final all = Offset.zero & size;
    canvas
      ..drawPath(
        Path()
          ..fillType = PathFillType.evenOdd
          ..addRect(all.inflate(1))
          ..addOval(all),
        Paint()..color = colors.ground.withValues(alpha: 0.76),
      )
      ..drawOval(
        all.deflate(1),
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2
          ..color = colors.ink,
      );
  }

  @override
  bool shouldRepaint(_Ring oldDelegate) => colors != oldDelegate.colors;
}

/// The part of [photo] inside [cut] as a small square JPEG. Only the colours are taken
/// over: what the camera has written into its file, above all the place, stays behind.
@visibleForTesting
Future<Uint8List> smallPhoto(ui.Image photo, Rect cut) async {
  const all = Rect.fromLTWH(0, 0, 512, 512);
  final recorder = ui.PictureRecorder();
  Canvas(recorder)
    // A picture may have holes, a JPEG has none.
    ..drawRect(all, Paint()..color = Colors.white)
    ..drawImageRect(
      photo,
      cut,
      all,
      Paint()..filterQuality = FilterQuality.medium,
    );
  final picture = recorder.endRecording();
  final small = await picture.toImage(512, 512);
  final pixels = await small.toByteData();
  picture.dispose();
  small.dispose();
  return compute(_jpeg, pixels!.buffer.asUint8List());
}

Uint8List _jpeg(Uint8List rgba) => img.encodeJpg(
  img.Image.fromBytes(
    width: 512,
    height: 512,
    bytes: rgba.buffer,
    numChannels: 4,
  ),
  quality: 86,
);
