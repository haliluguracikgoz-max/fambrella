/// How a feature plugs into the app. One import for every `*_module.dart`:
/// `import 'package:fambrella/modules/modules.dart';`
library;

export 'package:fambrella/core/fb_build.dart';
export 'package:fambrella/core/map/fb_map.dart';
export 'package:fambrella/core/map/fb_map_page.dart';
export 'package:fambrella/core/native/native.dart';
export 'package:fambrella/core/network.dart' show networkProvider;
export 'package:fambrella/core/open_outside.dart';
export 'package:fambrella/core/ui/ui.dart';
export 'package:fambrella/domain/domain.dart';
export 'package:fambrella/modules/calling.dart';
export 'package:fambrella/modules/close_contacts_sheet.dart';
export 'package:fambrella/modules/emergency.dart';
export 'package:fambrella/modules/feature_module.dart';
export 'package:fambrella/modules/health_consent.dart';
export 'package:fambrella/modules/home_banners.dart';
export 'package:fambrella/modules/language_sheet.dart';
export 'package:fambrella/modules/links.dart';
export 'package:fambrella/modules/lists/family_list.dart';
export 'package:fambrella/modules/lists/list_page.dart';
export 'package:fambrella/modules/lists/list_writer.dart';
export 'package:fambrella/modules/lists/name_sheet.dart';
export 'package:fambrella/modules/lit_member.dart';
export 'package:fambrella/modules/lower_buttons.dart';
export 'package:fambrella/modules/my_photo.dart' show changeMyPhoto;
export 'package:fambrella/modules/people_banner.dart';
export 'package:fambrella/modules/people_picker.dart';
export 'package:fambrella/modules/person_parts.dart';
export 'package:fambrella/modules/phone_sheet.dart';
export 'package:fambrella/modules/round_stage.dart';
export 'package:fambrella/modules/screen_on.dart';
export 'package:fambrella/modules/share_again.dart';
export 'package:fambrella/modules/shop.dart';
export 'package:fambrella/modules/siren_choice.dart';
export 'package:fambrella/modules/stage.dart';
export 'package:flutter_riverpod/flutter_riverpod.dart';
export 'package:go_router/go_router.dart';
