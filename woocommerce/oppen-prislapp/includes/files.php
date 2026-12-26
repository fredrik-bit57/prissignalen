<?php
/**
 * Writes the price file every hour, a few products at a time, and answers when someone asks for the files.
 */

defined( 'ABSPATH' ) || exit;

const OPPEN_PRISLAPP_PERMISSION = '/oppen-prislapp.json';
const OPPEN_PRISLAPP_PRICES     = '/oppen-prislapp-priser.json';
const OPPEN_PRISLAPP_BATCH      = 100;
const OPPEN_PRISLAPP_HOURLY     = 'oppen_prislapp_hourly';
const OPPEN_PRISLAPP_CONTINUE   = 'oppen_prislapp_continue';

/** What the store has entered. `yes` is false until someone has ticked the box. */
function oppen_prislapp_store(): array {
	return (array) get_option( 'oppen_prislapp_store', array() ) + array(
		'yes'        => false,
		'company'    => '',
		'org_number' => '',
		'contact'    => '',
	);
}

/** Why the files cannot be shared from this site, in words for the store. */
function oppen_prislapp_obstacles(): array {
	$obstacles = array();
	if ( 0 !== strpos( home_url(), 'https://' ) ) {
		$obstacles[] = 'Webbplatsens adress i WordPress börjar inte med https://.';
	}
	if ( '' !== trim( (string) wp_parse_url( home_url(), PHP_URL_PATH ), '/' ) ) {
		$obstacles[] = 'WordPress ligger i en undermapp. Filen måste ligga högst upp på webbplatsen.';
	}
	if ( 'SEK' !== get_option( 'woocommerce_currency' ) ) {
		$obstacles[] = 'Butikens valuta är inte svenska kronor.';
	}
	if ( 'SE' !== WC()->countries->get_base_country() ) {
		$obstacles[] = 'Butiken ligger inte i Sverige enligt WooCommerce, så svensk moms kan inte räknas ut.';
	}
	return $obstacles;
}

function oppen_prislapp_is_on(): bool {
	return oppen_prislapp_store()['yes'] && ! oppen_prislapp_obstacles();
}

// --- writing the price file ---

function oppen_prislapp_path( string $name ): string {
	return trailingslashit( wp_upload_dir( null, false )['basedir'] ) . 'oppen-prislapp/' . $name;
}

function oppen_prislapp_start(): void {
	if ( ! oppen_prislapp_is_on() ) {
		return;
	}
	if ( ! as_has_scheduled_action( OPPEN_PRISLAPP_HOURLY ) ) {
		as_schedule_recurring_action( time() + HOUR_IN_SECONDS, HOUR_IN_SECONDS, OPPEN_PRISLAPP_HOURLY, array(), 'oppen-prislapp', true );
	}
	as_unschedule_all_actions( OPPEN_PRISLAPP_CONTINUE );
	wp_mkdir_p( oppen_prislapp_path( '' ) );
	$run = array( 'id' => wp_generate_password( 12, false ), 'started' => time(), 'last' => 0, 'count' => 0, 'left' => 0 );
	foreach ( (array) glob( oppen_prislapp_path( '*.part' ) ) as $old ) {
		wp_delete_file( $old );
	}
	oppen_prislapp_continue( $run );
}

function oppen_prislapp_stop(): void {
	if ( function_exists( 'as_unschedule_all_actions' ) ) {
		as_unschedule_all_actions( OPPEN_PRISLAPP_HOURLY );
		as_unschedule_all_actions( OPPEN_PRISLAPP_CONTINUE );
	}
}

/** Adds the next products to the file being written, and plans the rest. */
function oppen_prislapp_continue( array $run ): void {
	// Prices are read as a visitor who is not signed in, so that no personal price gets out.
	$user = get_current_user_id();
	wp_set_current_user( 0 );
	try {
		$ids  = wc_get_products( array( 'status' => 'publish', 'limit' => -1, 'return' => 'ids', 'orderby' => 'ID', 'order' => 'ASC' ) );
		$rest = array_filter( $ids, fn( $id ) => $id > $run['last'] );
		$part = oppen_prislapp_path( $run['id'] . '.part' );
		$text = '';
		foreach ( array_slice( $rest, 0, OPPEN_PRISLAPP_BATCH ) as $id ) {
			$product     = wc_get_product( $id );
			$run['last'] = $id;
			if ( ! $product ) {
				continue;
			}
			list( $lines, $left ) = oppen_prislapp_lines( $product );
			$run['count']        += count( $lines );
			$run['left']         += $left;
			foreach ( $lines as $line ) {
				$text .= $line . "\n";
			}
		}
	} finally {
		wp_set_current_user( $user );
	}
	if ( false === file_put_contents( $part, $text, FILE_APPEND ) ) {
		wc_get_logger()->error( "Could not write $part", array( 'source' => 'oppen-prislapp' ) );
		return;
	}
	if ( count( $rest ) > OPPEN_PRISLAPP_BATCH ) {
		as_enqueue_async_action( OPPEN_PRISLAPP_CONTINUE, array( $run ), 'oppen-prislapp' );
		return;
	}
	oppen_prislapp_finish( $run, $part );
}

/** Puts the products together to one file. The old file stays until the new one is complete. */
function oppen_prislapp_finish( array $run, string $part ): void {
	$ready = $part . '.json';
	$to    = fopen( $ready, 'w' );
	$head  = OppenPrislapp::price_file( array( null ), ( new DateTimeImmutable( '@' . $run['started'] ) )->setTimezone( wp_timezone() ) );
	fwrite( $to, str_replace( '[null]}', '[', wp_json_encode( $head, JSON_UNESCAPED_SLASHES ) ) );
	$from = fopen( $part, 'r' );
	for ( $first = true; false !== ( $line = fgets( $from ) ); $first = false ) {
		fwrite( $to, ( $first ? '' : ',' ) . "\n" . rtrim( $line, "\n" ) );
	}
	fwrite( $to, "\n]}\n" );
	fclose( $from );
	fclose( $to );
	wp_delete_file( $part );
	rename( $ready, oppen_prislapp_path( 'priser.json' ) );
	update_option( 'oppen_prislapp_result', array( 'time' => $run['started'], 'count' => $run['count'], 'left' => $run['left'] ), false );
}

add_action( OPPEN_PRISLAPP_HOURLY, 'oppen_prislapp_start' );
add_action( OPPEN_PRISLAPP_CONTINUE, 'oppen_prislapp_continue' );

// --- answering ---

function oppen_prislapp_permission(): array {
	$store  = oppen_prislapp_store();
	$result = (array) get_option( 'oppen_prislapp_result', array() );
	return OppenPrislapp::permission(
		array(
			'name'       => html_entity_decode( get_bloginfo( 'name' ), ENT_QUOTES, 'UTF-8' ),
			'url'        => home_url(),
			'company'    => $store['company'],
			'org_number' => $store['org_number'],
			'contact'    => $store['contact'],
			'note'       => empty( $result['left'] ) ? '' : 'Varor utan ett fast pris, till exempel paket och abonnemang, är inte med.',
		),
		array( array( 'format' => 'price-file', 'url' => home_url( OPPEN_PRISLAPP_PRICES ) ) )
	);
}

function oppen_prislapp_answer(): void {
	$path = wp_parse_url( wp_unslash( $_SERVER['REQUEST_URI'] ?? '' ), PHP_URL_PATH ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
	if ( ! in_array( $path, array( OPPEN_PRISLAPP_PERMISSION, OPPEN_PRISLAPP_PRICES ), true ) || ! oppen_prislapp_is_on() ) {
		return;
	}
	$file = oppen_prislapp_path( 'priser.json' );
	if ( ! is_readable( $file ) ) {
		status_header( 503 );
		header( 'Retry-After: 600' );
		exit;
	}
	status_header( 200 );
	header( 'Content-Type: application/json; charset=utf-8' );
	header( 'Access-Control-Allow-Origin: *' );
	header( 'Cache-Control: public, max-age=600' );
	if ( OPPEN_PRISLAPP_PRICES === $path ) {
		header( 'Last-Modified: ' . gmdate( 'D, d M Y H:i:s', filemtime( $file ) ) . ' GMT' );
		readfile( $file );
	} else {
		echo wp_json_encode( oppen_prislapp_permission(), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT );
	}
	exit;
}
add_action( 'wp_loaded', 'oppen_prislapp_answer' );
