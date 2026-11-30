/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    /** Set by middleware when an admin browses a coming_soon storefront. */
    previewMode?: boolean;
  }
}
