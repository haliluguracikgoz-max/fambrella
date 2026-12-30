import 'package:fambrella/core/ui/fb_icons.dart';
import 'package:flutter/widgets.dart';

enum PlaceKind {
  home,
  school,
  work,
  other;

  IconData get icon => switch (this) {
    home => FbIcons.house,
    school => FbIcons.graduationCap,
    work => FbIcons.briefcase,
    other => FbIcons.mapPin,
  };
}
