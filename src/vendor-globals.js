/**
 * Animation libraries, installed as globals.
 *
 * These three used to arrive as separate `defer`-ed <script> tags from
 * jsdelivr. They now come from npm and are bundled by Vite into one
 * hashed, tree-shaken, same-origin chunk.
 *
 * The globals are load-bearing: index.html drives the preloader, the command
 * palette and the section transitions from inline <script> blocks that
 * reference `gsap`, `anime` and `Letterize` by bare name, and script.js does
 * the same. Timing is unchanged — a `type="module"` script and a `defer`
 * script both run after parsing and before DOMContentLoaded, and this module
 * sits at the same place in <head> the CDN tags did, so it still executes
 * ahead of script.js.
 */

import gsap from 'gsap';
import anime from 'animejs';
import Letterize from 'letterizejs';

window.gsap = gsap;
window.anime = anime;
window.Letterize = Letterize;
