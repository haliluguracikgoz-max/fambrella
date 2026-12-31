package online.fambrella.alert.card

/**
 * The page of an alert that nobody may see above the lock screen, see [online.fambrella.alert.board.Alert.isNeutral]. The
 * manifest does not allow it there, so Android asks for the lock before it opens it.
 */
internal class NeutralActivity : AlertActivity() {
    override val behindLock = true
}
