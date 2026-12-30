import '../../support/app.dart';

void main() {
  shotGroup('sos');
  shotScreen('sos', 'options', Links.emergency);
  shotScreen('sos', 'sos', Links.sos('1'), looks: const [Look.tr]);
}
