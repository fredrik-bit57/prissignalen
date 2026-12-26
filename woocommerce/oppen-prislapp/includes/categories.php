<?php
/**
 * Lets the store match its own categories to the ones suggested beside the standard. Nothing here has to be filled in.
 */

defined( 'ABSPATH' ) || exit;

const OPPEN_PRISLAPP_CATEGORIES = 'oppen_prislapp_categories';
// 'yes' or 'no': whether the store's own names are in the price file.
const OPPEN_PRISLAPP_OWN_NAMES = 'oppen_prislapp_own_names';
// A category that should not get the choice of the one above it.
const OPPEN_PRISLAPP_NONE = '-';

/** The suggested list, as code => array( sv, parent ). build.sh puts the file here. */
function oppen_prislapp_suggested(): array {
	static $suggested = null;
	if ( null === $suggested ) {
		$suggested = array();
		$list     = json_decode( file_get_contents( __DIR__ . '/kategorier.json' ), true );
		foreach ( $list['categories'] as $category ) {
			$suggested[ $category['code'] ] = $category + array( 'parent' => '' );
		}
	}
	return $suggested;
}

/** The suggested codes above this one: mejeri and mat for mjolk. */
function oppen_prislapp_above( string $code ): array {
	$above = array();
	while ( '' !== ( $code = oppen_prislapp_suggested()[ $code ]['parent'] ?? '' ) ) {
		$above[] = $code;
	}
	return $above;
}

/** The suggested code for one of the store's categories: its own choice, or else that of the closest one above. */
function oppen_prislapp_category( int $term_id ): string {
	$chosen = (array) get_option( OPPEN_PRISLAPP_CATEGORIES, array() );
	foreach ( array_merge( array( $term_id ), get_ancestors( $term_id, 'product_cat', 'taxonomy' ) ) as $id ) {
		if ( isset( $chosen[ $id ] ) ) {
			return isset( oppen_prislapp_suggested()[ $chosen[ $id ] ] ) ? $chosen[ $id ] : '';
		}
	}
	return '';
}

/** The categories of a product: the suggested codes, and then the store's own names. */
function oppen_prislapp_categories_of( WC_Product $product ): array {
	$codes = array_values( array_unique( array_filter( array_map( 'oppen_prislapp_category', $product->get_category_ids() ) ) ) );
	// mjolk already says mejeri and mat, so those two are left out next to it.
	$codes = array_diff( $codes, array_merge( array(), ...array_map( 'oppen_prislapp_above', $codes ) ) );
	$names = oppen_prislapp_sends_own_names() ? oppen_prislapp_own_names_of( $product ) : array();
	return array_values( array_unique( array_merge( $codes, $names ) ) );
}

function oppen_prislapp_sends_own_names(): bool {
	return 'no' !== get_option( OPPEN_PRISLAPP_OWN_NAMES, 'yes' );
}

/** The store's names for the product's categories, and for those above them. A service cannot know that Tröjor is part of Barn. */
function oppen_prislapp_own_names_of( WC_Product $product ): array {
	$names = array();
	foreach ( $product->get_category_ids() as $id ) {
		foreach ( array_merge( array_reverse( get_ancestors( $id, 'product_cat', 'taxonomy' ) ), array( $id ) ) as $term_id ) {
			// WooCommerce puts products that have no category in this one.
			if ( (int) get_option( 'default_product_cat' ) === (int) $term_id ) {
				continue;
			}
			$term = get_term( $term_id, 'product_cat' );
			$name = $term instanceof WP_Term ? trim( html_entity_decode( $term->name, ENT_QUOTES, 'UTF-8' ) ) : '';
			if ( isset( oppen_prislapp_suggested()[ $name ] ) ) {
				// A store's own "spel" can be board games, and must not be taken for the code spel.
				$name = ucfirst( $name );
			}
			$names[] = $name;
		}
	}
	return array_filter( $names, fn( $name ) => '' !== $name );
}

// --- the form ---

add_action(
	'admin_post_oppen_prislapp_categories',
	function () {
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_die( 'Du får inte ändra butikens inställningar.', '', array( 'response' => 403 ) );
		}
		check_admin_referer( 'oppen_prislapp_categories' );
		$chosen = (array) get_option( OPPEN_PRISLAPP_CATEGORIES, array() );
		// Only categories in the form are changed, because a server can cut off a form with very many fields.
		foreach ( array_map( 'sanitize_text_field', wp_unslash( (array) ( $_POST['category'] ?? array() ) ) ) as $id => $code ) {
			unset( $chosen[ (int) $id ] );
			if ( OPPEN_PRISLAPP_NONE === $code || isset( oppen_prislapp_suggested()[ $code ] ) ) {
				$chosen[ (int) $id ] = $code;
			}
		}
		update_option( OPPEN_PRISLAPP_CATEGORIES, $chosen, false );
		update_option( OPPEN_PRISLAPP_OWN_NAMES, isset( $_POST['own_names'] ) ? 'yes' : 'no', false );
		oppen_prislapp_start();
		wp_safe_redirect( add_query_arg( 'categories', '1', oppen_prislapp_page_url() ) . '#kategorier' );
		exit;
	}
);

/** The store's categories in the order they are shown, each with how deep it lies. */
function oppen_prislapp_own_categories(): array {
	$terms = get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => false ) );
	$under = array();
	foreach ( is_array( $terms ) ? $terms : array() as $term ) {
		$under[ $term->parent ][] = $term;
	}
	$list = array();
	$add  = function ( int $parent, int $depth ) use ( &$add, &$list, $under ) {
		foreach ( $under[ $parent ] ?? array() as $term ) {
			$list[] = array( $term, $depth );
			$add( $term->term_id, $depth + 1 );
		}
	};
	$add( 0, 0 );
	return $list;
}

/** A suggested category with the same name, to point out to the store. It is never chosen for them. */
function oppen_prislapp_same_name( string $name ): string {
	foreach ( oppen_prislapp_suggested() as $code => $category ) {
		if ( mb_strtolower( $category['sv'] ) === mb_strtolower( $name ) ) {
			return $code;
		}
	}
	return '';
}

function oppen_prislapp_show_categories(): void {
	$own = oppen_prislapp_own_categories();
	if ( ! $own ) {
		return;
	}
	$chosen  = (array) get_option( OPPEN_PRISLAPP_CATEGORIES, array() );
	$options = array();
	foreach ( oppen_prislapp_suggested() as $code => $category ) {
		$options[ $code ] = str_repeat( '– ', count( oppen_prislapp_above( $code ) ) ) . $category['sv'];
	}
	?>
	<h2 id="kategorier">Kategorier</h2>
	<?php
	if ( isset( $_GET['categories'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		oppen_prislapp_notice( 'success inline', 'Kategorierna är sparade.' );
	}
	?>
	<p>Butikens egna kategorinamn följer med i prisfilen. Du kan också välja vilken av de föreslagna kategorierna som passar för var och en av dem, så blir varorna lättare att hitta. Det är frivilligt. Listan är ett förslag och inte en del av standarden. En underkategori får samma val som kategorin ovanför, om du inte väljer något annat.</p>
	<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" id="oppen-prislapp-categories">
		<input type="hidden" name="action" value="oppen_prislapp_categories">
		<?php wp_nonce_field( 'oppen_prislapp_categories' ); ?>
		<p><label><input type="checkbox" name="own_names" value="1" <?php checked( oppen_prislapp_sends_own_names() ); ?>> Ta med butikens egna kategorinamn</label></p>
		<table class="widefat striped" style="max-width: 50rem">
			<thead><tr><th scope="col">Butikens kategori</th><th scope="col">Föreslagen kategori</th></tr></thead>
			<tbody>
			<?php
			foreach ( $own as list( $term, $depth ) ) :
				$name  = html_entity_decode( $term->name, ENT_QUOTES, 'UTF-8' );
				$value = $chosen[ $term->term_id ] ?? '';
				$same  = '' === $value ? oppen_prislapp_same_name( $name ) : '';
				$field = 'category-' . $term->term_id;
				?>
				<tr>
					<td><label for="<?php echo esc_attr( $field ); ?>"><?php echo esc_html( str_repeat( '– ', $depth ) . $name ); ?></label></td>
					<td>
						<select id="<?php echo esc_attr( $field ); ?>" name="category[<?php echo (int) $term->term_id; ?>]">
							<option value=""><?php echo esc_html( $depth ? 'Samma som ovanför' : 'Ingen' ); ?></option>
							<?php if ( $depth ) : ?>
								<option value="<?php echo esc_attr( OPPEN_PRISLAPP_NONE ); ?>" <?php selected( $value, OPPEN_PRISLAPP_NONE ); ?>>Ingen</option>
							<?php endif; ?>
							<?php foreach ( $options as $code => $label ) : ?>
								<option value="<?php echo esc_attr( $code ); ?>" <?php selected( $value, $code ); ?>><?php echo esc_html( $label ); ?></option>
							<?php endforeach; ?>
						</select>
						<?php echo esc_html( $same ? 'Förslag: ' . oppen_prislapp_suggested()[ $same ]['sv'] : '' ); ?>
					</td>
				</tr>
			<?php endforeach; ?>
			</tbody>
		</table>
		<?php submit_button( 'Spara kategorierna' ); ?>
	</form>
	<script>
		// Sends only what has been changed, because a server can cut off a form with very many fields.
		document.getElementById( 'oppen-prislapp-categories' ).addEventListener( 'submit', ( event ) => {
			for ( const select of event.target.querySelectorAll( 'select' ) ) {
				select.disabled = select.selectedIndex === Math.max( 0, [ ...select.options ].findIndex( ( option ) => option.defaultSelected ) );
			}
		} );
		// The browser's back button can show the page as it was left.
		window.addEventListener( 'pageshow', () => {
			for ( const select of document.querySelectorAll( '#oppen-prislapp-categories select' ) ) {
				select.disabled = false;
			}
		} );
	</script>
	<?php
}
