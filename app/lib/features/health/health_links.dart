/// The addresses inside this feature. The ones that others may use are `Links.health` and
/// `Links.healthConsent`.
abstract final class HealthLinks {
  static String of(String memberId) => '/health/$memberId';

  /// One's own medicines, see `features/meds`.
  static const medicines = '/meds';
}
