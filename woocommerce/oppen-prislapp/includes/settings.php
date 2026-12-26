<?php
/**
 * The page under WooCommerce where the store turns sharing on and off.
 */

defined( 'ABSPATH' ) || exit;

const OPPEN_PRISLAPP_PAGE = 'oppen-prislapp';

add_action(
	'admin_menu',
	function () {
		add_submenu_page( 'woocommerce', 'Öppen prislapp', 'Öppen prislapp', 'manage_woocommerce', OPPEN_PRISLAPP_PAGE, 'oppen_prislapp_show_page' );
	},
	60
);

add_filter(
	'plugin_action_links_oppen-prislapp/oppen-prislapp.php',
	fn( $links ) => array_merge( array( '<a href="' . esc_url( oppen_prislapp_page_url() ) . '">Inställningar</a>' ), $links )
);

function oppen_prislapp_page_url(): string {
	return admin_url( 'admin.php?page=' . OPPEN_PRISLAPP_PAGE );
}

/** What is wrong with the answers on the page, in words for the store. */
function oppen_prislapp_mistakes( array $store ): array {
	$mistakes = array();
	if ( ! $store['share'] && ! $store['test'] ) {
		return $mistakes;
	}
	if ( '' === $store['company'] ) {
		$mistakes[] = 'Skriv företaget bakom butiken.';
	}
	if ( '' !== $store['org_number'] && ! preg_match( '/^\d{6}-\d{4}$/D', $store['org_number'] ) ) {
		$mistakes[] = 'Skriv organisationsnumret som 556000-0000, eller lämna fältet tomt.';
	} elseif ( OppenPrislapp::is_personal_number( $store['org_number'] ) ) {
		$mistakes[] = 'Numret är ett personnummer och sparades inte. Lämna fältet tomt.';
	}
	if ( ! empty( $store['bad_contact'] ) ) {
		$mistakes[] = 'E-postadressen är inte giltig.';
	}
	return $mistakes;
}

add_action(
	'admin_post_oppen_prislapp',
	function () {
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_die( 'Du får inte ändra butikens inställningar.', '', array( 'response' => 403 ) );
		}
		check_admin_referer( 'oppen_prislapp' );
		$given = fn( $name ) => sanitize_text_field( wp_unslash( $_POST[ $name ] ?? '' ) );
		$store = array(
			'share'      => 'share' === $given( 'mode' ),
			'test'       => 'test' === $given( 'mode' ),
			'company'    => $given( 'company' ),
			'org_number' => $given( 'org_number' ),
			'contact'    => sanitize_email( $given( 'contact' ) ),
			'standard'   => OppenPrislapp::STANDARD,
		);
		// With a mistake in it, the rest is still kept, but nothing is shared.
		$mistakes     = oppen_prislapp_mistakes( $store + array( 'bad_contact' => '' !== $given( 'contact' ) && ! is_email( $store['contact'] ) ) );
		$store['share'] = $store['share'] && ! $mistakes;
		$store['test']  = $store['test'] && ! $mistakes;
		if ( preg_match( '/^\d{6}-\d{4}$/D', $store['org_number'] ) && OppenPrislapp::is_personal_number( $store['org_number'] ) ) {
			$store['org_number'] = '';
		}
		set_transient( 'oppen_prislapp_mistakes_' . get_current_user_id(), $mistakes, MINUTE_IN_SECONDS );
		update_option( 'oppen_prislapp_store', $store );
		if ( $store['share'] || $store['test'] ) {
			oppen_prislapp_start();
			oppen_prislapp_keep_going();
		} else {
			oppen_prislapp_stop();
		}
		wp_safe_redirect( add_query_arg( $mistakes ? 'mistake' : 'saved', '1', oppen_prislapp_page_url() ) );
		exit;
	}
);

/** Asks for the file like a visitor would, because a web server or a security plugin can stop it on the way. */
function oppen_prislapp_reaches_visitors(): bool {
	$answer = wp_remote_get( add_query_arg( 'kontroll', time(), oppen_prislapp_site( oppen_prislapp_address() ) ), array( 'timeout' => 10 ) );
	$file   = json_decode( wp_remote_retrieve_body( $answer ), true );
	return 200 === wp_remote_retrieve_response_code( $answer ) && OppenPrislapp::STANDARD === ( $file['standard'] ?? '' );
}

function oppen_prislapp_notice( string $kind, string $text ): void {
	printf( '<div class="notice notice-%s"><p>%s</p></div>', esc_attr( $kind ), esc_html( $text ) );
}

function oppen_prislapp_show_status(): void {
	$result = get_option( 'oppen_prislapp_result' );
	if ( $result && ! $result['count'] ) {
		oppen_prislapp_notice( 'warning', 'Inga varor med ett fast pris hittades, så ingen prisfil delas.' );
		return;
	}
	if ( ! $result ) {
		oppen_prislapp_notice( 'info', 'Prisfilen skrivs för första gången. Ladda om sidan om en stund.' );
		return;
	}
	if ( ! oppen_prislapp_ready() ) {
		oppen_prislapp_notice( 'error', 'Prisfilen har inte kunnat uppdateras och delas därför inte. Felet kan stå under WooCommerce, Status, Loggar. Spara sidan för att försöka igen.' );
		return;
	}
	$reached = oppen_prislapp_reaches_visitors();
	if ( ! $reached ) {
		oppen_prislapp_notice(
			'warning',
			'Filen gick inte att läsa från webbplatsen. Kontrollera att permalänkar är påslagna under Inställningar, och att inget säkerhetstillägg stoppar ' . oppen_prislapp_address() . '.'
		);
	}
	$share = oppen_prislapp_store()['share'];
	$mail  = 'mailto:hej@prissignalen.se?subject=' . rawurlencode( $share ? 'Ny butik med Öppen prislapp' : 'Testkörning av Öppen prislapp' ) . '&body=' . rawurlencode( oppen_prislapp_site( oppen_prislapp_address() ) );
	?>
	<h2><?php echo esc_html( $reached ? ( $share ? 'Priserna delas' : 'Testfilen är publicerad' ) : 'Prisfilen är klar' ); ?></h2>
	<p>
		<?php echo esc_html( sprintf( 'Antal priser i filen: %d. Senast uppdaterad %s. Filen uppdateras en gång i timmen.', $result['count'], wp_date( 'j F H:i', $result['time'] ) ) ); ?>
		<?php echo esc_html( $result['left'] ? sprintf( 'Antal varor som inte är med: %d. De saknar ett fast pris eller är av en sort som inte stöds.', $result['left'] ) : '' ); ?>
	</p>
	<p>
		<a href="<?php echo esc_url( oppen_prislapp_site( oppen_prislapp_address() ) ); ?>">Butikens fil</a> ·
		<a href="<?php echo esc_url( oppen_prislapp_site( OPPEN_PRISLAPP_PRICES ) ); ?>">Prisfilen</a>
	</p>
	<p><a class="button" href="<?php echo esc_url( $mail ); ?>"><?php echo esc_html( $share ? 'Mejla Prissignalen för att komma med på listan' : 'Mejla Prissignalen och be om en testkörning' ); ?></a></p>
	<?php
}

function oppen_prislapp_show_page(): void {
	$store     = oppen_prislapp_store();
	$obstacles = oppen_prislapp_obstacles();
	echo '<div class="wrap"><h1>Öppen prislapp</h1>';
	// phpcs:disable WordPress.Security.NonceVerification.Recommended
	if ( isset( $_GET['mistake'] ) ) {
		foreach ( get_transient( 'oppen_prislapp_mistakes_' . get_current_user_id() ) ?: array() as $mistake ) {
			oppen_prislapp_notice( 'error', $mistake );
		}
		oppen_prislapp_notice( 'info', 'Butikens priser delas inte.' );
	} elseif ( isset( $_GET['saved'] ) ) {
		oppen_prislapp_notice( 'success', $store['share'] ? 'Sparat.' : ( $store['test'] ? 'Sparat. Butiken testar och är inte ansluten.' : 'Sparat. Butikens priser delas inte.' ) );
	}
	// phpcs:enable
	foreach ( $obstacles as $obstacle ) {
		oppen_prislapp_notice( 'error', $obstacle . ' Priserna kan inte delas förrän det är ändrat.' );
	}
	if ( ( $store['share'] || $store['test'] ) && OppenPrislapp::STANDARD !== $store['standard'] ) {
		oppen_prislapp_notice( 'warning', 'Öppen prislapp har en ny version. Priserna delas igen när du har läst hur den fungerar och sparat sidan.' );
	}
	if ( oppen_prislapp_is_on() ) {
		oppen_prislapp_show_status();
	}
	?>
	<p>Öppen prislapp är en gemensam standard, så att alla butiker kan dela sina priser på samma sätt. När du delar priserna får vem som helst läsa, jämföra och följa butikens priser. Tillägget delar varornas namn, artikelnummer, streckkod, pris, lagerstatus och adress, och kategori om du har valt det längre ner. Kommande reor delas inte förrän de har börjat.</p>
	<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
		<input type="hidden" name="action" value="oppen_prislapp">
		<?php wp_nonce_field( 'oppen_prislapp' ); ?>
		<table class="form-table" role="presentation">
			<tr>
				<th scope="row"><label for="company">Företaget bakom butiken</label></th>
				<td><input class="regular-text" id="company" name="company" value="<?php echo esc_attr( $store['company'] ); ?>" placeholder="Butiken Exempel AB"></td>
			</tr>
			<tr>
				<th scope="row"><label for="org_number">Organisationsnummer</label></th>
				<td>
					<input id="org_number" name="org_number" value="<?php echo esc_attr( $store['org_number'] ); ?>" placeholder="559999-9999">
					<p class="description">Frivilligt. Har du enskild firma, lämna tomt. Numret är då ditt personnummer, och filen kan läsas av alla.</p>
				</td>
			</tr>
			<tr>
				<th scope="row"><label for="contact">E-post för frågor om priser</label></th>
				<td>
					<input class="regular-text" type="email" id="contact" name="contact" value="<?php echo esc_attr( $store['contact'] ); ?>">
					<p class="description">Adressen blir offentlig. Använd en gemensam adress, inte en persons.</p>
				</td>
			</tr>
			<tr>
				<th scope="row">Dela priserna</th>
				<td>
					<p><label><input type="radio" name="mode" value="off" <?php checked( ! $store['share'] && ! $store['test'] ); ?>> Av</label></p>
					<p><label><input type="radio" name="mode" value="test" <?php checked( $store['test'] ); ?>> Testa</label></p>
					<p class="description">Filen får namnet <?php echo esc_html( ltrim( OPPEN_PRISLAPP_TEST, '/' ) ); ?>, och butiken är inte ansluten. Mejla Prissignalen för en testkörning, där inget sparas eller visas. Filerna är ändå offentliga.</p>
					<p><label><input type="radio" name="mode" value="share" <?php checked( $store['share'] ); ?>> Dela priserna öppet</label></p>
					<p class="description">Vem som helst får då hämta, spara, jämföra och dela priserna, även kommersiellt. Välj Av för att sluta. Priser som redan har hämtats får finnas kvar. <a href="<?php echo esc_url( OppenPrislapp::STANDARD ); ?>">Så fungerar det</a>.</p>
				</td>
			</tr>
		</table>
		<?php submit_button( 'Spara' ); ?>
	</form>
	<?php
	oppen_prislapp_show_categories();
	echo '</div>';
}
