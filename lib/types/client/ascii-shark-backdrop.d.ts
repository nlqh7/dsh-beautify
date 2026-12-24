/** Attribute marking the backdrop as active on `<body>`. */
export declare const ASCII_SHARK_BACKDROP_ATTRIBUTE = "data-dsh-ascii-shark";
/** `data-skin-chrome` value of the ocean canvas. */
export declare const ASCII_SHARK_STAGE = "ascii-stage";
/**
 * Paint the ocean for the current host appearance.
 */
export declare function mountAsciiSharkBackdrop(): void;
/**
 * Take the backdrop off, leaving the host's background exactly as it was.
 * The stylesheet stays behind: it only matches while the attribute is present.
 */
export declare function unmountAsciiSharkBackdrop(): void;
//# sourceMappingURL=ascii-shark-backdrop.d.ts.map