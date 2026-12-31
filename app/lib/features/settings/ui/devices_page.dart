import 'dart:async';

import 'package:collection/collection.dart';
import 'package:fambrella/core/l10n/glue.dart';
import 'package:fambrella/features/settings/data/sign_ins.dart';
import 'package:fambrella/features/settings/ui/page_parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Where this person is signed in. A sign-in they have not looked at yet is the one lit
/// thing on the page, until they say whether it was them.
class DevicesPage extends ConsumerStatefulWidget {
  const DevicesPage({super.key});

  @override
  ConsumerState<DevicesPage> createState() => _DevicesPageState();
}

class _DevicesPageState extends ConsumerState<DevicesPage> {
  /// The new one that was signed out here.
  Device? _signedOut;
  bool _isBusy = false;
  bool _isEndingOthers = false;
  String? _problem;

  @override
  void initState() {
    super.initState();
    // Whoever comes from the message about a new sign-in must not see an older list.
    if (ref.read(devicesProvider).hasValue) {
      unawaited(ref.read(devicesProvider.notifier).refresh());
    }
  }

  Future<void> _signOut(Device device) async {
    setState(() {
      _isBusy = true;
      _problem = null;
    });
    try {
      await signOutDevice(ref, device);
      if (mounted) setState(() => _signedOut = device);
    } on ApiError catch (e) {
      if (mounted) setState(() => _problem = e.stillSignedIn(context.l10n));
    } finally {
      if (mounted) setState(() => _isBusy = false);
    }
  }

  Future<void> _signOutOthers(Device? newest) async {
    setState(() {
      _isEndingOthers = true;
      _problem = null;
    });
    try {
      await signOutOthers(ref);
      if (mounted) setState(() => _signedOut = newest);
    } on ApiError catch (e) {
      if (mounted) setState(() => _problem = e.stillSignedIn(context.l10n));
    } finally {
      if (mounted) setState(() => _isEndingOthers = false);
    }
  }

  void _wasMe(Device device) {
    ref.read(knownSignInsProvider.notifier).add(device);
    setState(() => _problem = null);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final devices = ref.watch(devicesProvider);
    final known = devices.hasError ? null : devices.valueOrNull?.value;
    final newest = ref.watch(newSignInProvider);
    final signedOut = _signedOut;
    return FbPage(
      title: known == null
          ? l10n.settingsDevices
          : l10n.settingsDevicesTitle(n: known.length),
      onRefresh: ref.read(devicesProvider.notifier).refresh,
      body: FbData(
        value: devices,
        onRetry: ref.read(devicesProvider.notifier).refresh,
        skeleton: const FbSkeletonRows(count: 2),
        builder: (context, devices) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            FbGroup.people(
              children: [
                if (newest != null)
                  _NewSignIn(
                    newest,
                    isBusy: _isBusy || _isEndingOthers,
                    problem: _problem,
                    onSignOut: () => _signOut(newest),
                    onMine: () => _wasMe(newest),
                  )
                else if (signedOut != null)
                  _SignedOut(signedOut),
                for (final device in _inOrder(devices))
                  if (device.id != newest?.id)
                    _DeviceRow(device, isOnly: devices.length == 1),
              ],
            ),
            // With one other device its own row does the same.
            if (devices.length > 2)
              Padding(
                padding: FbSpace.page.copyWith(top: FbSpace.x4),
                child: FbButton.outline(
                  l10n.settingsSignOutOthers,
                  busy: _isEndingOthers,
                  onPressed: _isBusy ? null : () => _signOutOthers(newest),
                ),
              ),
            if (newest == null && _problem != null)
              Padding(
                padding: FbSpace.page.copyWith(top: FbSpace.x2),
                child: Problem(_problem!),
              ),
            if (devices.length > 1) PageNote(l10n.settingsDevicesNote),
          ],
        ),
      ),
    );
  }

  /// The one in the hand first, then the ones used last.
  static List<Device> _inOrder(List<Device> devices) => [
    ...devices.where((device) => device.isCurrent),
    ...devices
        .where((device) => !device.isCurrent)
        .sortedBy((device) => device.lastSeenAt ?? device.signedInAt)
        .reversed,
  ];
}

class _NewSignIn extends StatelessWidget {
  const _NewSignIn(
    this.device, {
    required this.isBusy,
    required this.problem,
    required this.onSignOut,
    required this.onMine,
  });

  final Device device;
  final bool isBusy;
  final String? problem;
  final VoidCallback onSignOut;
  final VoidCallback onMine;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final c = context.colors;
    final t = context.type;
    final format = context.format;
    final when = format.moment(device.signedInAt);
    return _Block(
      disc: _Disc(device.icon, isLit: true),
      children: [
        Text(
          l10n.settingsNewSignIn(device: device.name(context)),
          style: t.heading,
        ),
        Text(
          format.sentence(
            device.isMain ? l10n.settingsNewMain(when: when) : when,
          ),
          style: t.body.tabular.tinted(c.inkSoft),
        ),
        const SizedBox(height: FbSpace.x2),
        Wrap(
          spacing: FbSpace.x2,
          children: [
            FbButton(
              l10n.settingsSignItOut,
              dense: true,
              expand: false,
              busy: isBusy,
              onPressed: onSignOut,
            ),
            FbButton.outline(
              l10n.settingsWasMe,
              dense: true,
              expand: false,
              onPressed: isBusy ? null : onMine,
            ),
          ],
        ),
        if (problem != null)
          Padding(
            padding: const EdgeInsets.only(top: FbSpace.x1),
            child: Problem(problem!),
          ),
      ],
    );
  }
}

/// What else to do when somebody else had the code from the mailbox.
class _SignedOut extends StatelessWidget {
  const _SignedOut(this.device);

  final Device device;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final t = context.type;
    return Semantics(
      liveRegion: true,
      child: _Block(
        disc: const _Disc(FbIcons.check),
        children: [
          Text(
            l10n.settingsSignedOut(device: device.name(context)),
            style: t.heading,
          ),
          Text(
            l10n.settingsSignedOutHint,
            style: t.body.tinted(context.colors.inkSoft),
          ),
        ],
      ),
    );
  }
}

class _Block extends StatelessWidget {
  const _Block({required this.disc, required this.children});

  final Widget disc;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: FbSpace.item,
      children: [
        disc,
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: children,
          ),
        ),
      ],
    ),
  );
}

/// In the place of a face.
class _Disc extends StatelessWidget {
  const _Disc(this.icon, {this.isLit = false});

  final IconData icon;
  final bool isLit;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return SizedBox.square(
      dimension: 44,
      child: DecoratedBox(
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: isLit ? c.sun : null,
          border: isLit ? null : Border.all(color: c.ring, width: 1.5),
        ),
        child: Icon(icon, size: 24, color: isLit ? c.onSun : c.ink),
      ),
    );
  }
}

class _DeviceRow extends StatelessWidget {
  const _DeviceRow(this.device, {required this.isOnly});

  final Device device;
  final bool isOnly;

  @override
  Widget build(BuildContext context) {
    // The phone in the hand is signed out on one's own page.
    final canDo = !device.isCurrent || !device.isMain;
    return FbRow(
      leading: _Disc(device.icon),
      title: device.name(context),
      subtitle: device.words(context, isOnly: isOnly),
      onTap: canDo
          ? () =>
                showFbSheet<void>(context, builder: (_) => _DeviceSheet(device))
          : null,
    );
  }
}

/// What can be done with one device. Tapping its row was the question, so nothing here
/// asks again.
class _DeviceSheet extends ConsumerStatefulWidget {
  const _DeviceSheet(this.device);

  final Device device;

  @override
  ConsumerState<_DeviceSheet> createState() => _DeviceSheetState();
}

enum _Step { main, signOut }

class _DeviceSheetState extends ConsumerState<_DeviceSheet> {
  _Step? _running;
  String? _problem;

  Future<void> _do(
    _Step step,
    Future<void> Function(WidgetRef ref, Device device) run,
  ) async {
    setState(() {
      _running = step;
      _problem = null;
    });
    try {
      await run(ref, widget.device);
      if (mounted) closeFbSheet(context);
    } on ApiError catch (e) {
      if (!mounted) return;
      final l10n = context.l10n;
      setState(() {
        _running = null;
        _problem = step == _Step.main ? e.text(l10n) : e.stillSignedIn(l10n);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final device = widget.device;
    Widget? sign(_Step step) => _running == step ? const FbSpinner() : null;
    return FbSheet(
      title: device.name(context),
      message: device.words(context),
      children: [
        FbGroup(
          children: [
            if (!device.isMain)
              FbRow(
                icon: FbIcons.mapPin,
                title: l10n.settingsMakeMain,
                subtitle: l10n.settingsMakeMainDetail,
                trailing: sign(_Step.main),
                onTap: _running == null
                    ? () => _do(_Step.main, makeMainDevice)
                    : null,
              ),
            if (!device.isCurrent)
              FbRow(
                icon: FbIcons.signOut,
                title: l10n.settingsSignItOut,
                trailing: sign(_Step.signOut),
                onTap: _running == null
                    ? () => _do(_Step.signOut, signOutDevice)
                    : null,
              ),
          ],
        ),
        if (_problem != null)
          Padding(
            padding: FbSpace.page.copyWith(top: FbSpace.x2),
            child: Problem(_problem!),
          ),
      ],
    );
  }
}

/// How a device is called and drawn, here and on the banner at home.
extension DeviceWords on Device {
  IconData get icon => switch (kind) {
    DeviceKind.phone => FbIcons.deviceMobile,
    DeviceKind.tablet => FbIcons.deviceTablet,
  };

  /// "Pixel 9" stays in one piece.
  String name(BuildContext context) => context.format.isolate(glueDate(model));

  /// "Bu telefon, ana cihazın", "Ana cihaz", "Son kullanım: 2 saat önce". With one device
  /// there is no main one to speak of.
  String words(BuildContext context, {bool isOnly = false}) {
    final l10n = context.l10n;
    if (isCurrent) {
      final isMain = this.isMain && !isOnly;
      return switch (kind) {
        DeviceKind.phone when isMain => l10n.settingsThisPhoneMain,
        DeviceKind.phone => l10n.settingsThisPhone,
        DeviceKind.tablet when isMain => l10n.settingsThisTabletMain,
        DeviceKind.tablet => l10n.settingsThisTablet,
      };
    }
    if (isMain) return l10n.settingsMainDevice;
    final seen = lastSeenAt;
    return seen == null
        ? context.format.sentence(context.format.moment(signedInAt))
        : l10n.settingsLastUsed(when: context.format.ago(seen));
  }
}

extension on ApiError {
  /// Why a device is still signed in.
  String stillSignedIn(L10n l10n) =>
      code == ApiErrorCode.offline ? l10n.settingsStillSignedIn : text(l10n);
}
