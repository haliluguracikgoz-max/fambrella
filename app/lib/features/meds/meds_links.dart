/// The addresses inside this feature. The one that others may use is `Links.med`.
abstract final class MedsLinks {
  static const mine = '/meds';
  static String of(String memberId) => '/meds/of/$memberId';
  static String week({required String of}) => '/meds/week/$of';

  /// For [of], or for the person who uses this phone.
  static String add({String? of}) =>
      of == null ? '/meds/add' : '/meds/add?for=$of';
  static String edit(String medId) => '/meds/$medId/edit';
}
