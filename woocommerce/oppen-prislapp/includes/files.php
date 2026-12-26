<?php
/**
 * Writes the price file every hour, a few products at a time, and answers when someone asks for the files.
 */

defined( 'ABSPATH' ) || exit;

const OPPEN_PRISLAPP_STORE      = '/oppen-prislapp.json';
// The same file while the store only tests. Nobody reads it unless the store asks.
const OPPEN_PRISLAPP_TEST       = '/oppen-prislapp-test.json';
const OPPEN_PRISLAPP_PRICES     = '/oppen-prislapp-priser.json';
const OPPEN_PRISLAPP_BATCH      = 100;
// Old prices are worse than none.
const OPPEN_PRISLAPP_TOO_OLD    = 2 * DAY_IN_SECONDS;
const OPPEN_PRISLAPP_HOURLY     = 'oppen_prislapp_hourly';
const OPPEN_PRISLAPP_CONTINUE   = 'oppen_prislapp_continue';

/** What the store has entered. `share` and `test` are false until someone has chosen one of them. */
function oppen_prislapp_store(): array {
	return (array) get_option( 'oppen_prislapp_store', array() ) + array(
		'share'      => false,
		'test'       => false,
		'company'    => '',
		'org_number' => '',
		'contact'    => '',
		'standard'   => '',
	);
}

/** The address of the site itself. home_url() can have a language added to it by other plugins. */
function oppen_prislapp_site( string $path = '' ): string {
	return untrailingslashit( get_option( 'home' ) ) . $path;
}

/** Why the files cannot be shared from this site, in words for the store. */
function oppen_prislapp_obstacles(): array {
	$obstacles = array();
	if ( ! function_exists( 'WC' ) ) {
		return array( 'WooCommerce är inte påslaget.' );
	}
	if ( 'yes' === get_option( 'woocommerce_coming_soon' ) ) {
		$obstacles[] = 'Butiken är inte öppen än enligt WooCommerce.';
	}
	if ( 0 !== strpos( oppen_prislapp_site(), 'https://' ) ) {
		$obstacles[] = 'Webbplatsens adress i WordPress börjar inte med https://.';
	}
	if ( '' !== trim( (string) wp_parse_url( oppen_prislapp_site(), PHP_URL_PATH ), '/' ) ) {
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

/** Where the store's file is, which depends on whether the store shares its prices or only tests. */
function oppen_prislapp_address(): string {
	return oppen_prislapp_store()['share'] ? OPPEN_PRISLAPP_STORE : OPPEN_PRISLAPP_TEST;
}

/** Whether the files are published, for everyone or as a test. */
function oppen_prislapp_is_on(): bool {
	$store = oppen_prislapp_store();
	// An update of the plugin can bring a new version of the standard. It applies once the store has saved its settings again.
	return ( $store['share'] || $store['test'] ) && OppenPrislapp::STANDARD === $store['standard'] && ! oppen_prislapp_obstacles();
}

// --- writing the price file ---

function oppen_prislapp_path( string $name ): string {
	return trailingslashit( wp_upload_dir( null, false )['basedir'] ) . 'oppen-prislapp/' . $name;
}

/** When the prices in the finished file were read, or 0 when there is no file that may be shared. */
function oppen_prislapp_ready(): int {
	$time = (int) ( get_option( 'oppen_prislapp_result' )['time'] ?? 0 );
	return is_readable( oppen_prislapp_path( 'priser.json' ) ) && $time > time() - OPPEN_PRISLAPP_TOO_OLD ? $time : 0;
}

/** Plans the hourly update if it is missing. It is after the plugin has been off, or if WooCommerce gave up after errors. */
function oppen_prislapp_keep_going(): void {
	if ( oppen_prislapp_is_on() && ! as_has_scheduled_action( OPPEN_PRISLAPP_HOURLY ) ) {
		as_schedule_recurring_action( time(), HOUR_IN_SECONDS, OPPEN_PRISLAPP_HOURLY, array(), 'oppen-prislapp', true );
	}
}

function oppen_prislapp_hourly(): void {
	// A large store can need more than an hour, and must be allowed to finish.
	$run = get_option( 'oppen_prislapp_run' );
	if ( $run && $run['started'] > time() - 6 * HOUR_IN_SECONDS && as_has_scheduled_action( OPPEN_PRISLAPP_CONTINUE ) ) {
		return;
	}
	oppen_prislapp_start();
}

function oppen_prislapp_start(): void {
	if ( ! oppen_prislapp_is_on() ) {
		return;
	}
	as_unschedule_all_actions( OPPEN_PRISLAPP_CONTINUE );
	oppen_prislapp_delete_files( '*.part*' );
	wp_mkdir_p( oppen_prislapp_path( '' ) );
	$run = array( 'id' => strtolower( wp_generate_password( 12, false ) ), 'started' => time(), 'last' => 0, 'count' => 0, 'left' => 0 );
	update_option( 'oppen_prislapp_run', array( 'id' => $run['id'], 'started' => $run['started'] ), false );
	oppen_prislapp_continue( $run );
}

/** Stops sharing. The files are removed too, because they lie in a folder that anyone can read. */
function oppen_prislapp_stop(): void {
	if ( function_exists( 'as_unschedule_all_actions' ) ) {
		as_unschedule_all_actions( OPPEN_PRISLAPP_HOURLY );
		as_unschedule_all_actions( OPPEN_PRISLAPP_CONTINUE );
	}
	delete_option( 'oppen_prislapp_run' );
	delete_option( 'oppen_prislapp_result' );
	oppen_prislapp_delete_files( '*' );
}

function oppen_prislapp_delete_files( string $pattern ): void {
	foreach ( (array) glob( oppen_prislapp_path( $pattern ) ) as $file ) {
		wp_delete_file( $file );
	}
}

/** Asks the database and not the memory, because someone can save the settings while a file is being written. */
function oppen_prislapp_is_current( array $run ): bool {
	wp_cache_delete( 'oppen_prislapp_run', 'options' );
	$current = get_option( 'oppen_prislapp_run' );
	return $current && $current['id'] === $run['id'];
}

/** Adds the next products to the file being written, and plans the rest. */
function oppen_prislapp_continue( array $run ): void {
	if ( ! oppen_prislapp_is_current( $run ) ) {
		return;
	}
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
	if ( ! oppen_prislapp_is_current( $run ) ) {
		return;
	}
	if ( strlen( $text ) !== file_put_contents( $part, $text, FILE_APPEND ) ) {
		oppen_prislapp_log( "could not write $part" );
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
	$result = array( 'time' => $run['started'], 'count' => $run['count'], 'left' => $run['left'] );
	delete_option( 'oppen_prislapp_run' );
	if ( ! $run['count'] ) {
		// The standard has no empty price file, and an old one would show prices that are gone.
		oppen_prislapp_delete_files( '*' );
		update_option( 'oppen_prislapp_result', $result, false );
		return;
	}
	$ready = $part . '.json';
	$to    = fopen( $ready, 'w' );
	$from  = fopen( $part, 'r' );
	if ( ! $to || ! $from ) {
		oppen_prislapp_log( "could not write $ready" );
		return;
	}
	$head    = OppenPrislapp::price_file( array( null ), ( new DateTimeImmutable( '@' . $run['started'] ) )->setTimezone( wp_timezone() ) );
	$written = fwrite( $to, str_replace( '[null]}', '[', wp_json_encode( $head, JSON_UNESCAPED_SLASHES ) ) );
	for ( $first = true; $written && false !== ( $line = fgets( $from ) ); $first = false ) {
		$text    = ( $first ? '' : ',' ) . "\n" . rtrim( $line, "\n" );
		$written = strlen( $text ) === fwrite( $to, $text );
	}
	$written = $written && fwrite( $to, "\n]}\n" );
	fclose( $from );
	$written = fclose( $to ) && $written;
	wp_delete_file( $part );
	if ( ! $written || ! rename( $ready, oppen_prislapp_path( 'priser.json' ) ) ) {
		oppen_prislapp_log( "could not write $ready, the disk may be full" );
		return;
	}
	update_option( 'oppen_prislapp_result', $result, false );
}

function oppen_prislapp_log( string $problem ): void {
	wc_get_logger()->error( $problem, array( 'source' => 'oppen-prislapp' ) );
}

add_action( OPPEN_PRISLAPP_HOURLY, 'oppen_prislapp_hourly' );
add_action( OPPEN_PRISLAPP_CONTINUE, 'oppen_prislapp_continue' );
add_action( 'admin_init', 'oppen_prislapp_keep_going' );

// --- answering ---

function oppen_prislapp_store_file(): array {
	$store  = oppen_prislapp_store();
	$result = (array) get_option( 'oppen_prislapp_result', array() );
	return OppenPrislapp::store_file(
		array(
			'name'       => html_entity_decode( get_bloginfo( 'name' ), ENT_QUOTES, 'UTF-8' ),
			'url'        => oppen_prislapp_site(),
			'company'    => $store['company'],
			'org_number' => $store['org_number'],
			'contact'    => $store['contact'],
			'note'       => empty( $result['left'] ) ? '' : 'Varor utan ett fast pris, till exempel paket och abonnemang, är inte med.',
		),
		array( array( 'format' => 'price-file', 'url' => oppen_prislapp_site( OPPEN_PRISLAPP_PRICES ) ) )
	);
}

function oppen_prislapp_answer(): void {
	$path = wp_parse_url( wp_unslash( $_SERVER['REQUEST_URI'] ?? '' ), PHP_URL_PATH ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
	if ( ! in_array( $path, array( oppen_prislapp_address(), OPPEN_PRISLAPP_PRICES ), true ) || ! oppen_prislapp_is_on() ) {
		return;
	}
	$file = oppen_prislapp_path( 'priser.json' );
	if ( ! oppen_prislapp_ready() ) {
		oppen_prislapp_keep_going();
		status_header( 503 );
		header( 'Retry-After: 600' );
		exit;
	}
	// Anything other plugins have written so far would make the file unreadable.
	while ( ob_get_level() && ob_end_clean() ) {
		continue;
	}
	status_header( 200 );
	header( 'Content-Type: application/json; charset=utf-8' );
	header( 'Access-Control-Allow-Origin: *' );
	header( 'Cache-Control: public, max-age=600' );
	if ( OPPEN_PRISLAPP_PRICES === $path ) {
		header( 'Last-Modified: ' . gmdate( 'D, d M Y H:i:s', filemtime( $file ) ) . ' GMT' );
		readfile( $file );
	} else {
		echo wp_json_encode( oppen_prislapp_store_file(), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT );
	}
	exit;
}
add_action( 'wp_loaded', 'oppen_prislapp_answer' );
