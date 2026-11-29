import * as THREE from 'three';

document.addEventListener("DOMContentLoaded", () => {
    const text = document.querySelector('.animated-text');
    if (text) text.classList.add('animate');

    const footerText = document.getElementById('footer-text');
    const currentYear = new Date().getFullYear();

    footerText.textContent = `© ${currentYear} Suryanarayan Renjith. All rights reserved.`;

    function changeTextWithGSAP(newText) {
        gsap.to(footerText, {
            duration: 0.3,
            opacity: 0,
            y: -4,
            ease: "power2.out",
            onComplete: function() {
                footerText.textContent = newText;
                gsap.fromTo(footerText,
                    { opacity: 0, y: 4 },
                    { duration: 0.3, opacity: 1, y: 0, ease: "power2.out" }
                );
            }
        });
    }

    const copyrightText = `© ${currentYear} Suryanarayan Renjith. All rights reserved.`;
    function isAudioPlaybackAvailable() {
        return window.__audioPlaybackAvailable !== false;
    }
    footerText.addEventListener('mouseover', function() {
        if (!isAudioPlaybackAvailable()) return;
        changeTextWithGSAP('Music Credits: Suryanarayan Renjith.');
    });

    footerText.addEventListener('mouseout', function() {
        changeTextWithGSAP(copyrightText);
    });

    window.addEventListener('audioPlaybackUnavailable', function () {
        if (footerText.textContent.indexOf('Music Credits') !== -1) {
            changeTextWithGSAP(copyrightText);
        }
    });

    function initMagneticButtons() {
        const magneticEls = document.querySelectorAll('.center-button, .help-button');
        magneticEls.forEach(btn => {
            if (btn.dataset.magnetic) return;
            btn.dataset.magnetic = 'true';

            let pendingX = 0, pendingY = 0;
            let frameScheduled = false;
            const flushMagnetic = () => {
                frameScheduled = false;
                gsap.to(btn, {
                    x: pendingX * 0.3,
                    y: pendingY * 0.3,
                    duration: 0.4,
                    ease: "power2.out"
                });
            };

            btn.addEventListener('mousemove', (e) => {
                const rect = btn.getBoundingClientRect();
                pendingX = e.clientX - rect.left - rect.width / 2;
                pendingY = e.clientY - rect.top - rect.height / 2;
                if (!frameScheduled) {
                    frameScheduled = true;
                    requestAnimationFrame(flushMagnetic);
                }
            });
            btn.addEventListener('mouseleave', () => {
                gsap.to(btn, {
                    x: 0,
                    y: 0,
                    duration: 0.6,
                    ease: "elastic.out(1, 0.4)"
                });
            });
        });
    }

    function isHyperModeEnabled() {
        return document.body.classList.contains('experimental-hyper-mode');
    }

    function getSectionTitleTargets(content) {
        if (!content) return [];

        const explicitTitles = Array.from(content.querySelectorAll('.animated-text'));
        if (explicitTitles.length) return explicitTitles;

        const fallbackTitle = content.querySelector('h1');
        return fallbackTitle ? [fallbackTitle] : [];
    }

    function getTitleGenerationText(title) {
        const storedText = title.dataset.titleGenerationSource;
        const currentText = title.textContent || '';
        return (storedText || currentText).replace(/\s+/g, ' ').trim();
    }

    function getTitleGenerationProfile() {
        const width = window.innerWidth || document.documentElement.clientWidth || 1024;
        const coarsePointer = window.matchMedia &&
            window.matchMedia('(pointer: coarse)').matches;
        const hyper = isHyperModeEnabled();

        if (width <= 480) {
            return {
                firstDelay: hyper ? 70 : 115,
                minDelay: hyper ? 10 : 24,
                maxDelay: hyper ? 38 : 68,
                wordPauseMin: hyper ? 8 : 24,
                wordPauseMax: hyper ? 38 : 72,
                punctuationPauseMin: hyper ? 35 : 80,
                punctuationPauseMax: hyper ? 90 : 145,
                microPauseChance: hyper ? 0.08 : 0.12,
                burstChance: hyper ? 0.54 : 0.34,
                maxChunk: hyper ? 3 : 2,
                stepDuration: hyper ? 14 : 20,
                perCharDuration: hyper ? 5 : 8,
                finalHold: hyper ? 180 : 340,
                cursorNudge: false,
                textPulse: false,
                finalDrift: '0.04em'
            };
        }

        if (width <= 1024 || coarsePointer) {
            return {
                firstDelay: hyper ? 60 : 105,
                minDelay: hyper ? 9 : 18,
                maxDelay: hyper ? 34 : 62,
                wordPauseMin: hyper ? 8 : 20,
                wordPauseMax: hyper ? 35 : 66,
                punctuationPauseMin: hyper ? 32 : 72,
                punctuationPauseMax: hyper ? 82 : 130,
                microPauseChance: hyper ? 0.1 : 0.16,
                burstChance: hyper ? 0.58 : 0.42,
                maxChunk: hyper ? 4 : 3,
                stepDuration: hyper ? 12 : 18,
                perCharDuration: hyper ? 4 : 7,
                finalHold: hyper ? 190 : 380,
                cursorNudge: true,
                textPulse: false,
                finalDrift: '0.055em'
            };
        }

        return {
            firstDelay: hyper ? 50 : 95,
            minDelay: hyper ? 8 : 14,
            maxDelay: hyper ? 30 : 58,
            wordPauseMin: hyper ? 7 : 18,
            wordPauseMax: hyper ? 28 : 64,
            punctuationPauseMin: hyper ? 28 : 68,
            punctuationPauseMax: hyper ? 76 : 126,
            microPauseChance: hyper ? 0.12 : 0.2,
            burstChance: hyper ? 0.64 : 0.48,
            maxChunk: hyper ? 5 : 4,
            stepDuration: hyper ? 10 : 16,
            perCharDuration: hyper ? 4 : 6,
            finalHold: hyper ? 200 : 430,
            cursorNudge: true,
            textPulse: true,
            finalDrift: '0.07em'
        };
    }

    function randomBetween(min, max) {
        return min + Math.random() * (max - min);
    }

    function getTitleChunkLength(chars, index, profile) {
        if (/\s/.test(chars[index] || '')) return 1;

        let boundary = index;
        while (
            boundary < chars.length &&
            !/\s/.test(chars[boundary]) &&
            !/[.,!?;:()[\]{}]/.test(chars[boundary])
        ) {
            boundary += 1;
        }

        const remainingInWord = Math.max(1, boundary - index);
        const remaining = chars.length - index;
        const maxChunk = Math.min(profile.maxChunk, remainingInWord, remaining);
        const roll = Math.random();

        if (roll < profile.burstChance) return Math.max(1, maxChunk);
        if (roll < profile.burstChance + 0.32) return Math.min(2, maxChunk);
        return 1;
    }

    function getTitleStepDelay(chars, nextIndex, profile) {
        const previous = chars[nextIndex - 1] || '';
        const next = chars[nextIndex] || '';
        let delay = randomBetween(profile.minDelay, profile.maxDelay);

        if (/\s/.test(previous) || /\s/.test(next)) {
            delay += randomBetween(profile.wordPauseMin, profile.wordPauseMax);
        }
        if (/[.,!?;:]/.test(previous)) {
            delay += randomBetween(profile.punctuationPauseMin, profile.punctuationPauseMax);
        }
        if (Math.random() < profile.microPauseChance) {
            delay += randomBetween(36, 118);
        }
        if (nextIndex >= chars.length - 2) {
            delay += randomBetween(18, 58);
        }

        return delay;
    }

    function cleanupTitleGeneration(title, sourceText) {
        const fx = title.__titleGenerationFx;
        if (!fx) return;

        if (fx.stream) fx.stream.pause();
        if (fx.cursorBlink) fx.cursorBlink.pause();
        if (typeof anime !== 'undefined') {
            anime.remove(fx.state);
            anime.remove(fx.cursor);
        }
        if (typeof gsap !== 'undefined') {
            gsap.killTweensOf([fx.textEl, fx.cursor]);
        }
        if (fx.cursor) fx.cursor.remove();
        title.classList.remove('is-generating-title', 'is-generation-complete');
        title.textContent = sourceText || title.dataset.titleGenerationSource || title.textContent || '';
        title.style.minHeight = '';
        delete title.__titleGenerationFx;
    }

    function initSectionTitleGenerationFx(content) {
        if (!content || typeof anime === 'undefined') return;

        const reduceMotion = window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const titleTargets = getSectionTitleTargets(content);
        const profile = getTitleGenerationProfile();

        titleTargets.forEach((title, titleIndex) => {
            const sourceText = getTitleGenerationText(title);
            if (!sourceText) return;

            title.dataset.titleGenerationSource = sourceText;
            title.setAttribute('aria-label', sourceText);
            cleanupTitleGeneration(title, sourceText);

            if (reduceMotion) {
                title.textContent = sourceText;
                return;
            }

            const measuredHeight = title.getBoundingClientRect().height;
            if (measuredHeight > 0) {
                title.style.minHeight = `${Math.ceil(measuredHeight)}px`;
            }

            const chars = Array.from(sourceText);
            const state = { progress: 0 };
            const textEl = document.createElement('span');
            const cursor = document.createElement('span');
            textEl.className = 'title-generation-text';
            textEl.setAttribute('aria-hidden', 'true');
            cursor.className = 'title-generation-cursor';
            cursor.setAttribute('aria-hidden', 'true');

            title.__titleGenerationFx = {
                state,
                textEl,
                cursor,
                cursorBlink: null,
                stream: null,
                index: 0,
                lastRendered: -1
            };
            anime.remove(title);
            title.classList.add('is-generating-title');
            title.textContent = '';
            title.append(textEl, cursor);

            const fx = title.__titleGenerationFx;
            const render = (visibleCount) => {
                const count = Math.max(0, Math.min(chars.length, visibleCount));
                if (count === fx.lastRendered) return;
                fx.lastRendered = count;
                textEl.textContent = chars.slice(0, count).join('');
            };

            if (typeof gsap !== 'undefined') {
                gsap.fromTo(cursor,
                    { scaleY: 0.35 },
                    { scaleY: 1, duration: 0.24, ease: 'power2.out', overwrite: 'auto' }
                );
            }

            const cursorBlink = anime({
                targets: cursor,
                opacity: [0.95, 0.48],
                duration: 620,
                easing: 'easeInOutSine',
                direction: 'alternate',
                loop: true
            });
            fx.cursorBlink = cursorBlink;

            const finish = () => {
                render(chars.length);
                title.classList.add('is-generation-complete');
                cursorBlink.pause();

                if (typeof gsap !== 'undefined') {
                    gsap.fromTo(textEl,
                        { filter: 'brightness(1.22)' },
                        { filter: 'brightness(1)', duration: 0.36, ease: 'power2.out', overwrite: 'auto' }
                    );
                }

                anime.remove(cursor);
                anime.timeline({
                    complete: () => {
                        cursor.remove();
                        title.classList.remove('is-generating-title', 'is-generation-complete');
                        title.textContent = sourceText;
                        title.style.minHeight = '';
                        delete title.__titleGenerationFx;
                    }
                })
                    .add({
                        targets: cursor,
                        opacity: [0.95, 1],
                        scaleX: [1, 1.34],
                        scaleY: [1, 0.82],
                        duration: 150,
                        easing: 'easeOutQuad'
                    })
                    .add({
                        targets: cursor,
                        opacity: 0,
                        scaleX: 0.42,
                        scaleY: 0.3,
                        translateX: profile.finalDrift,
                        duration: 360,
                        delay: profile.finalHold,
                        easing: 'easeOutExpo'
                    });
            };

            const pulse = (chunkLength) => {
                if (typeof gsap === 'undefined') return;

                if (profile.cursorNudge) {
                    gsap.fromTo(cursor,
                        { x: Math.min(5, 1.4 + chunkLength * 0.9) },
                        { x: 0, duration: 0.18, ease: 'power3.out', overwrite: 'auto' }
                    );
                }
                if (profile.textPulse && Math.random() < 0.58) {
                    gsap.fromTo(textEl,
                        { filter: 'brightness(1.2)' },
                        { filter: 'brightness(1)', duration: 0.2, ease: 'power2.out', overwrite: 'auto' }
                    );
                }
            };

            const streamNext = (delay) => {
                if (!title.__titleGenerationFx) return;
                if (fx.index >= chars.length) {
                    finish();
                    return;
                }

                const startIndex = fx.index;
                const chunkLength = getTitleChunkLength(chars, startIndex, profile);
                const nextIndex = Math.min(chars.length, startIndex + chunkLength);

                fx.stream = anime({
                    targets: state,
                    progress: nextIndex,
                    duration: profile.stepDuration + chunkLength * profile.perCharDuration,
                    delay,
                    easing: 'easeOutQuad',
                    update: () => {
                        render(Math.floor(state.progress));
                    },
                    complete: () => {
                        fx.index = nextIndex;
                        state.progress = nextIndex;
                        render(nextIndex);
                        pulse(chunkLength);
                        streamNext(getTitleStepDelay(chars, nextIndex, profile));
                    }
                });
            };

            streamNext(profile.firstDelay + titleIndex * 110);
        });
    }

    window.animateContentIn = function() {
        const content = document.getElementById('content');
        if (!content) return;
        const hyper = isHyperModeEnabled();

        const canAnimateText = (el) => !hyper || !el.closest('.link-card');

        const headings = Array.from(content.querySelectorAll('h1, h2, h3, .animated-text')).filter(canAnimateText);
        const paragraphs = Array.from(content.querySelectorAll('p, .tagline')).filter(canAnimateText);
        const buttons = Array.from(content.querySelectorAll('.center-button, button, a[class]:not(.link-card)')).filter(canAnimateText);
        const listItems = Array.from(content.querySelectorAll('li:not(.link-card)')).filter(canAnimateText);
        const linkCards = Array.from(content.querySelectorAll('.link-card'));
        const visuals = Array.from(content.querySelectorAll('img, svg:not([data-sr-icon])'));
        const dividers = Array.from(content.querySelectorAll('hr, .divider'));

        const allEls = [headings, paragraphs, buttons, listItems, linkCards, visuals, dividers];
        const animatedTargets = allEls.flat();

        const resetAnimatedTextState = () => {
            if (!animatedTargets.length) return;
            gsap.set(animatedTargets, { opacity: 1 });
            gsap.set(animatedTargets, { clearProps: 'transform,filter,clipPath' });
        };

        if (animatedTargets.length) {
            gsap.killTweensOf(animatedTargets);
            gsap.set(animatedTargets, { clearProps: 'transform,filter,clipPath,opacity' });
        }

        allEls.forEach(group => {
            if (group.length) gsap.set(group, { opacity: 0 });
        });

        const tl = gsap.timeline({
            delay: hyper ? 0 : 0.05,
            defaults: { overwrite: 'auto' },
            onComplete: resetAnimatedTextState,
            onInterrupt: resetAnimatedTextState
        });

        if (headings.length) {
            tl.fromTo(headings,
                {
                    opacity: 0,
                    y: hyper ? 0 : 40,
                    x: 0,
                    scale: hyper ? 1 : 1,
                    clipPath: hyper ? 'inset(0 0 0% 0)' : 'inset(0 0 100% 0)',
                    filter: hyper ? 'blur(15px)' : 'blur(0px)'
                },
                {
                    opacity: 1,
                    y: 0,
                    x: 0,
                    scale: 1,
                    clipPath: 'inset(0 0 0% 0)',
                    filter: 'blur(0px)',
                    duration: hyper ? 0.2 : 0.8,
                    ease: hyper ? 'steps(4)' : 'power3.out',
                    stagger: hyper ? 0.03 : 0.12
                },
                0
            );
        }
        if (paragraphs.length) {
            tl.fromTo(paragraphs,
                { opacity: 0, y: hyper ? 0 : 25, filter: hyper ? 'blur(10px)' : 'blur(0px)' },
                {
                    opacity: 1,
                    y: 0,
                    filter: 'blur(0px)',
                    duration: hyper ? 0.18 : 0.6,
                    ease: hyper ? 'steps(2)' : 'power2.out',
                    stagger: hyper ? 0.025 : 0.08
                },
                0.09
            );
        }
        if (buttons.length) {
            tl.fromTo(buttons,
                { opacity: 0, y: hyper ? 46 : 20, scale: hyper ? 0.78 : 0.92 },
                {
                    opacity: 1,
                    y: 0,
                    scale: 1,
                    duration: hyper ? 0.18 : 0.6,
                    ease: hyper ? 'steps(2)' : 'back.out(1.4)',
                    stagger: hyper ? 0.03 : 0.1
                },
                0.14
            );
        }
        if (listItems.length) {
            tl.fromTo(listItems,
                { opacity: 0, x: -20 },
                { opacity: 1, x: 0, duration: 0.5, ease: 'power2.out', stagger: 0.06 },
                0.15
            );
        }
        if (visuals.length) {
            tl.fromTo(visuals,
                { opacity: 0, scale: 0.8 },
                { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(1.7)', stagger: 0.05 },
                0.25
            );
        }
        if (dividers.length) {
            tl.fromTo(dividers,
                { scaleX: 0, transformOrigin: 'left center' },
                { scaleX: 1, duration: 0.8, ease: 'power3.inOut', stagger: 0.1 },
                0.3
            );
        }

        if (linkCards.length && typeof anime === 'undefined') {
            tl.fromTo(linkCards,
                { opacity: 0, y: 20, scale: 0.95 },
                { opacity: 1, y: 0, scale: 1, duration: 0.6, ease: 'back.out(1.4)', stagger: 0.08 },
                0.2
            );
        }

        initMagneticButtons();

        if (typeof anime !== 'undefined') {
            initSectionTitleGenerationFx(content);

            if (linkCards.length) {
                anime({
                    targets: linkCards,
                    translateY: [20, 0],
                    opacity: [0, 1],
                    scale: [0.95, 1],
                    easing: 'easeOutExpo',
                    duration: 700,
                    delay: anime.stagger(80, { start: 200 })
                });
            }

            linkCards.forEach(card => {
                if (card.dataset.animeHover) return;
                card.dataset.animeHover = 'true';

                card.addEventListener('mouseenter', () => {
                    const hyper = isHyperModeEnabled();
                    anime.remove(card);
                    anime({
                        targets: card,
                        scale: hyper ? 1.05 : 1.03,
                        translateY: hyper ? -6 : -3,
                        boxShadow: hyper
                            ? '0 14px 36px rgba(255,255,255,0.14)'
                            : '0 8px 30px rgba(255,255,255,0.08)',
                        easing: 'easeOutExpo',
                        duration: hyper ? 320 : 260
                    });
                });

                card.addEventListener('mouseleave', () => {
                    anime.remove(card);
                    anime({
                        targets: card,
                        scale: 1,
                        translateY: 0,
                        boxShadow: '0 2px 8px rgba(255,255,255,0)',
                        easing: 'easeOutExpo',
                        duration: 320
                    });
                });
            });
        }
    };

    window.gsapTransitionOut = function(content, direction) {
        return new Promise(resolve => {
            const hyper = isHyperModeEnabled();
            const isVertical = direction === 'up' || direction === 'down';
            const dirMult = (direction === 'down' || direction === 'right') ? -1 : 1;
            let finished = false;
            const finish = () => {
                if (finished) return;
                finished = true;
                gsap.set(content, {
                    clearProps: 'transform,rotationX,rotationY,rotationZ,rotate,scale,scaleX,scaleY,x,y,filter'
                });
                resolve();
            };

            gsap.killTweensOf(content);

            if (hyper) {
                gsap.to(content, {
                    opacity: 0,
                    scale: 0.62,
                    y: isVertical ? dirMult * 240 : 0,
                    x: !isVertical ? dirMult * 300 : 0,
                    rotationY: !isVertical ? dirMult * -20 : 0,
                    rotationX: isVertical ? dirMult * 14 : 0,
                    filter: 'blur(30px)',
                    duration: 0.26,
                    ease: 'steps(4)',
                    force3D: true,
                    overwrite: 'auto',
                    onComplete: finish,
                    onInterrupt: finish
                });
                return;
            }

            const tl = gsap.timeline({
                defaults: { force3D: true, overwrite: 'auto' },
                onComplete: finish,
                onInterrupt: finish
            });

            tl.to(content, {
                scale: 0.985,
                filter: 'blur(3px)',
                duration: 0.12,
                ease: 'power1.in'
            }, 0);

            tl.to(content, {
                opacity: 0,
                scale: 0.9,
                y: isVertical ? dirMult * 75 : 0,
                x: !isVertical ? dirMult * 95 : 0,
                rotationY: !isVertical ? dirMult * -6 : 0,
                rotationX: isVertical ? dirMult * 4 : 0,
                filter: 'blur(12px)',
                duration: 0.42,
                ease: 'expo.in'
            }, 0.08);
        });
    };

    window.gsapTransitionIn = function(content, direction) {
        const hyper = isHyperModeEnabled();
        const isVertical = direction === 'up' || direction === 'down';
        const dirMult = (direction === 'down' || direction === 'right') ? 1 : -1;

        gsap.killTweensOf(content);

        gsap.set(content, {
            opacity: 0,
            scale: hyper ? 0.6 : 0.9,
            y: isVertical ? dirMult * (hyper ? 228 : 90) : 0,
            x: !isVertical ? dirMult * (hyper ? 260 : 110) : 0,
            rotationY: !isVertical ? dirMult * (hyper ? 20 : 6) : 0,
            rotationX: isVertical ? dirMult * (hyper ? -14 : -5) : 0,
            filter: hyper ? 'blur(28px)' : 'blur(14px)',
            force3D: true
        });

        window.animateContentIn();

        const cleanup = () => gsap.set(content, { clearProps: 'all' });

        if (hyper) {
            gsap.to(content, {
                opacity: 1,
                scale: 1,
                y: 0,
                x: 0,
                rotationY: 0,
                rotationX: 0,
                filter: 'blur(0px)',
                duration: 0.28,
                ease: 'steps(4)',
                force3D: true,
                overwrite: 'auto',
                onComplete: cleanup,
                onInterrupt: cleanup
            });
            return;
        }

        const tl = gsap.timeline({
            defaults: { force3D: true, overwrite: 'auto' },
            onComplete: cleanup,
            onInterrupt: cleanup
        });

        tl.to(content, {
            y: 0,
            x: 0,
            rotationX: 0,
            rotationY: 0,
            opacity: 1,
            duration: 0.62,
            ease: 'expo.out'
        }, 0);

        tl.to(content, {
            scale: 1,
            duration: 0.72,
            ease: 'expo.out'
        }, 0.02);

        tl.to(content, {
            filter: 'blur(0px)',
            duration: 0.55,
            ease: 'power2.out'
        }, 0.14);
    };

    window.gsapFadeSwap = function(content, directionHint) {
        return new Promise(resolve => {
            const hyper = isHyperModeEnabled();
            let finished = false;
            const finish = () => {
                if (finished) return;
                finished = true;
                gsap.set(content, {
                    clearProps: 'transform,rotationX,rotationY,rotationZ,rotate,scale,scaleX,scaleY,x,y,filter'
                });
                resolve();
            };
            gsap.killTweensOf(content);
            gsap.to(content, {
                opacity: 0,
                scale: hyper ? 0.76 : 0.965,
                y: hyper ? -70 : -12,
                filter: hyper ? 'blur(16px)' : 'blur(5px)',
                duration: hyper ? 0.16 : 0.24,
                ease: hyper ? 'steps(2)' : 'power2.in',
                force3D: true,
                overwrite: 'auto',
                onComplete: finish,
                onInterrupt: finish
            });
        });
    };

    window.gsapFadeIn = function(content) {
        const hyper = isHyperModeEnabled();

        gsap.killTweensOf(content);
        const cleanup = () => gsap.set(content, { clearProps: 'all' });

        gsap.fromTo(content,
            {
                opacity: 0,
                scale: hyper ? 0.72 : 0.965,
                y: hyper ? 95 : 14,
                filter: hyper ? 'blur(18px)' : 'blur(5px)'
            },
            {
                opacity: 1,
                scale: 1,
                y: 0,
                filter: 'blur(0px)',
                duration: hyper ? 0.24 : 0.48,
                ease: hyper ? 'steps(4)' : 'expo.out',
                force3D: true,
                overwrite: 'auto',
                onStart: () => {
                    window.animateContentIn();
                },
                onComplete: cleanup,
                onInterrupt: cleanup
            }
        );
    };

    initMagneticButtons();

    const navLinks = document.querySelectorAll('.menu-bar > ul > li > a');
    navLinks.forEach(link => {
        link.addEventListener('mouseenter', () => {
            if (typeof anime !== 'undefined') {
                anime.remove(link);
                anime({
                    targets: link,
                    translateY: -3,
                    letterSpacing: '2px',
                    easing: 'easeOutExpo',
                    duration: 300
                });
            } else {
                gsap.to(link, { y: -2, duration: 0.3, ease: "power2.out" });
            }
        });
        link.addEventListener('mouseleave', () => {
            if (typeof anime !== 'undefined') {
                anime.remove(link);
                anime({
                    targets: link,
                    translateY: 0,
                    letterSpacing: '0px',
                    easing: 'easeOutExpo',
                    duration: 300
                });
            } else {
                gsap.to(link, { y: 0, duration: 0.3, ease: "power2.out" });
            }
        });
    });

    if (footerText) {
        gsap.fromTo(footerText,
            { y: 20, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.6, ease: "power2.out", delay: 1 }
        );
    }

    window.gsapHeaderEntrance = function() {
        const header = document.querySelector('header');
        const menuBar = document.querySelector('.menu-bar');
        const menuItems = document.querySelectorAll('.menu-bar > ul > li');

        if (!header) return;

        if (menuBar) {
            menuBar.classList.remove('animate-menu-bar');
            menuItems.forEach(item => item.classList.remove('animate-menu-item'));
        }

        const tl = gsap.timeline();
        tl.fromTo(header,
            { y: -40, opacity: 0, scale: 0.95 },
            { y: 0, opacity: 1, scale: 1, duration: 0.9, ease: "power3.out" }
        );

        if (menuBar) {
            tl.fromTo(menuBar,
                { opacity: 0, y: -10 },
                { opacity: 1, y: 0, duration: 0.6, ease: "power2.out" },
                0.15
            );
        }

        if (menuItems.length) {
            tl.fromTo(menuItems,
                { opacity: 0, y: 12, scale: 0.9 },
                { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: "back.out(1.5)", stagger: 0.1 },
                0.25
            );
        }
    };

    const helpBtn = document.querySelector('.help-button');
    if (helpBtn) {
        if (typeof anime !== 'undefined') {
            anime({
                targets: helpBtn,
                scale: [0, 1],
                opacity: [0, 1],
                easing: 'easeOutElastic(1, 0.5)',
                duration: 800,
                delay: 1200
            });
        } else {
            gsap.fromTo(helpBtn,
                { scale: 0, opacity: 0 },
                { scale: 1, opacity: 1, duration: 0.5, ease: "back.out(2)", delay: 1.2 }
            );
        }
    }

    const progressBarDiv = document.querySelector('.progress-bar div');
    if (progressBarDiv) {
        window.addEventListener('sectionChanged', () => {
            gsap.fromTo(progressBarDiv,
                { boxShadow: '0 0 12px rgba(255,255,255,0.5)' },
                { boxShadow: '0 0 0px rgba(255,255,255,0)', duration: 1, ease: "power2.out" }
            );
        });
    }

    if (typeof anime !== 'undefined') {
        window.addEventListener('sectionChanged', () => {
            const indicator = document.getElementById('sectionIndicator');
            if (indicator) {
                anime({
                    targets: indicator,
                    scale: [1, 1.15, 1],
                    easing: 'easeOutElastic(1, 0.5)',
                    duration: 600
                });
            }

            const divider = document.querySelector('.section-indicator-divider');
            if (divider) {
                anime({
                    targets: divider,
                    scaleX: [1, 1.5, 1],
                    easing: 'easeOutExpo',
                    duration: 500
                });
            }
        });
    }

    function isWebGLAvailable() {
        try {
            const canvas = document.createElement('canvas');
            return !!(window.WebGLRenderingContext && (
                canvas.getContext('webgl') || canvas.getContext('experimental-webgl')
            ));
        } catch (e) {
            return false;
        }
    }

    if (isWebGLAvailable() && !window.__canvasFallbackActive) {
    const canvas = document.getElementById('animationCanvas');
    window.__webglStarfieldActive = true;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 4500);
    const renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);

    let starfieldFrozen = !!(window.__starfieldFreezeState && window.__starfieldFreezeState.frozen === true);
    let hyperGlowLevel = isHyperModeEnabled() ? 1 : 0;

    const pointLight = new THREE.PointLight(0xffffff, 1, 1000);
    pointLight.position.set(0, 0, 500);
    scene.add(camera);
    camera.add(pointLight);

    function halton(index, base) {
        let result = 0;
        let f = 1 / base;
        let i = index;
        while (i > 0) {
            result += f * (i % base);
            i = Math.floor(i / base);
            f /= base;
        }
        return result;
    }

    const starDensity = 0.0072;
    const FOV_DEG = 75;
    const BOUNDS_MARGIN = 1.18;

    function computeShellBounds(depthZ) {
        const aspect = Math.max(1, window.innerWidth / Math.max(1, window.innerHeight));
        const tanV = Math.tan(THREE.MathUtils.degToRad(FOV_DEG / 2));
        const tanH = tanV * aspect;
        return {
            x: depthZ * tanH * BOUNDS_MARGIN,
            y: depthZ * tanV * BOUNDS_MARGIN,
            z: depthZ
        };
    }

    const SHELL_PROFILES = {
        near: { depthZ: 700,  countShare: 0.24, baseSize: 3.0, twinkleAmp: 0.30, sizeSpread: 0.55, tint: 0.35, ring: 0, hyperBoost: 1.0, haltonOffset: 113, bright: 0.92, rate: 0.9 },
        main: { depthZ: 1300, countShare: 0.54, baseSize: 4.4, twinkleAmp: 0.26, sizeSpread: 0.60, tint: 0.40, ring: 0, hyperBoost: 1.8, haltonOffset: 0,   bright: 1.00, rate: 0.7 },
        far:  { depthZ: 2400, countShare: 0.22, baseSize: 3.6, twinkleAmp: 0.20, sizeSpread: 0.45, tint: 0.25, ring: 0, hyperBoost: 0.8, haltonOffset: 947, bright: 0.60, rate: 0.5 },
        hero: { depthZ: 1900, countShare: 0,    baseSize: 12,  twinkleAmp: 0.16, sizeSpread: 0.35, tint: 0.45, ring: 1, hyperBoost: 3.0, haltonOffset: 73,  bright: 1.00, rate: 0.35, fixedCount: 44 }
    };

    const STAR_TINTS = [
        [1.00, 1.00, 1.00],
        [0.86, 0.92, 1.00],
        [1.00, 0.95, 0.88],
        [0.92, 0.95, 1.00]
    ];

    function pickTint() {
        const r = Math.random();
        if (r < 0.70) return STAR_TINTS[0];
        if (r < 0.84) return STAR_TINTS[1];
        if (r < 0.93) return STAR_TINTS[2];
        return STAR_TINTS[3];
    }

    function computeShellCounts() {
        const total = Math.floor(window.innerWidth * window.innerHeight * starDensity);
        return {
            near: Math.max(80,  Math.floor(total * SHELL_PROFILES.near.countShare)),
            main: Math.max(160, Math.floor(total * SHELL_PROFILES.main.countShare)),
            far:  Math.max(80,  Math.floor(total * SHELL_PROFILES.far.countShare)),
            hero: SHELL_PROFILES.hero.fixedCount
        };
    }

    function fillShellVertices(shell) {
        const v = shell.vertices;
        const s = shell.speeds;
        const profile = shell.profile;
        const bx = shell.bounds.x;
        const by = shell.bounds.y;
        const bz = shell.bounds.z;
        const baseOffset = Math.floor(Math.random() * 4096) + profile.haltonOffset;
        for (let n = 0; n < shell.count; n++) {
            const i = n * 3;
            const idx = n + 1 + baseOffset;
            const h2 = halton(idx, 2);
            const h3 = halton(idx, 3);
            const h5 = halton(idx, 5);
            const jx = (Math.random() - 0.5) * 0.012;
            const jy = (Math.random() - 0.5) * 0.012;
            const jz = (Math.random() - 0.5) * 0.012;
            v[i]     = (h2 - 0.5 + jx) * bx * 2;
            v[i + 1] = (h3 - 0.5 + jy) * by * 2;
            v[i + 2] = (h5 - 0.5 + jz) * bz * 2;
            s[n] = Math.random() * 0.1 + 0.02;

            if (shell.sizes) {
                const scale = 1 + (Math.pow(Math.random(), 2.4) * 2.1 - 0.28) * profile.sizeSpread;
                shell.sizes[n] = profile.baseSize * Math.max(0.35, scale);
                shell.phases[n] = Math.random() * Math.PI * 2;
                shell.rates[n] = profile.rate * (0.45 + Math.random() * 1.5);
                shell.alphas[n] = 0.72 + Math.random() * 0.28;
                const tint = pickTint();
                shell.tints[i]     = tint[0];
                shell.tints[i + 1] = tint[1];
                shell.tints[i + 2] = tint[2];
            }
        }

        const attrs = shell.geometry.attributes;
        if (attrs.position && attrs.position.array === v) {
            attrs.position.needsUpdate = true;
            if (shell.sizes) {
                attrs.aSize.needsUpdate = true;
                attrs.aPhase.needsUpdate = true;
                attrs.aRate.needsUpdate = true;
                attrs.aAlpha.needsUpdate = true;
                attrs.aTint.needsUpdate = true;
            }
            return;
        }

        shell.geometry.setAttribute('position', new THREE.BufferAttribute(v, 3));
        if (shell.sizes) {
            shell.geometry.setAttribute('aSize', new THREE.BufferAttribute(shell.sizes, 1));
            shell.geometry.setAttribute('aPhase', new THREE.BufferAttribute(shell.phases, 1));
            shell.geometry.setAttribute('aRate', new THREE.BufferAttribute(shell.rates, 1));
            shell.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(shell.alphas, 1));
            shell.geometry.setAttribute('aTint', new THREE.BufferAttribute(shell.tints, 3));
        }
    }

    function makeSquareTexture() {
        const size = 64;
        const c = document.createElement('canvas');
        c.width = c.height = size;
        const g = c.getContext('2d');
        const core = size * 0.34;
        const off = (size - core) / 2;
        g.fillStyle = 'rgba(255,255,255,0.20)';
        g.fillRect(size * 0.22, size * 0.22, size * 0.56, size * 0.56);
        g.fillStyle = 'rgba(255,255,255,1)';
        g.fillRect(off, off, core, core);
        const tex = new THREE.CanvasTexture(c);
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        tex.needsUpdate = true;
        return tex;
    }

    const SQUARE_SPRITE = makeSquareTexture();

    let birthLevel = 1;
    const birthOrigin = new THREE.Vector2(0, 0);

    const STAR_VERT = [
        'attribute float aSize;',
        'attribute float aPhase;',
        'attribute float aRate;',
        'attribute float aAlpha;',
        'attribute vec3 aTint;',
        'uniform float uTime;',
        'uniform float uScale;',
        'uniform float uSizeScale;',
        'uniform float uOpacity;',
        'uniform float uBirth;',
        'uniform vec2 uBirthOrigin;',
        'uniform float uTwinkle;',
        'uniform float uTintMix;',
        'uniform vec3 uBase;',
        'varying float vAlpha;',
        'varying float vSize;',
        'varying vec3 vColor;',
        'void main() {',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  float wave = sin(uTime * aRate + aPhase);',
        '  float depth = max(-mv.z, 1.0);',
        '  float size = aSize * uSizeScale * (uScale / depth);',
        '  gl_PointSize = clamp(size, 1.8, 96.0);',
        '  vSize = gl_PointSize;',
        '  float shimmer = 1.0 - uTwinkle + uTwinkle * (0.5 + 0.5 * wave);',
        '  vAlpha = clamp(uOpacity * aAlpha * shimmer, 0.0, 1.0);',
        '  vColor = uBase * mix(vec3(1.0), aTint, uTintMix);',
        '  gl_Position = projectionMatrix * mv;',
        '  if (uBirth < 0.999) {',
        '    float seed = fract(aPhase * 7.31 + aRate * 3.17 + aSize * 1.93);',
        '    float t = clamp(uBirth * 1.6 - seed * 0.6, 0.0, 1.0);',
        '    float e = 1.0 - (1.0 - t) * (1.0 - t) * (1.0 - t);',
        '    gl_Position.xy = mix(uBirthOrigin * gl_Position.w, gl_Position.xy, e);',
        '    vAlpha *= smoothstep(0.0, 0.3, t);',
        '  }',
        '}'
    ].join('\n');

    const STAR_FRAG = [
        'uniform float uRing;',
        'varying float vAlpha;',
        'varying float vSize;',
        'varying vec3 vColor;',
        'void main() {',
        '  vec2 pc = gl_PointCoord * 2.0 - 1.0;',
        '  float d = max(abs(pc.x), abs(pc.y));',
        '  float aa = clamp(1.0 / max(vSize, 1.0), 0.02, 0.42);',
        '  float core = 1.0 - smoothstep(0.42 - aa, 0.42 + aa, d);',
        '  float halo = (1.0 - smoothstep(0.42, 1.0, d)) * 0.20;',
        '  float ring = 0.0;',
        '  if (uRing > 0.5) {',
        '    ring = (1.0 - smoothstep(0.0, aa * 1.5, abs(d - 0.84))) * 0.45;',
        '  }',
        '  float a = clamp(core + halo + ring, 0.0, 1.0) * vAlpha;',
        '  if (a < 0.004) discard;',
        '  gl_FragColor = vec4(vColor, a);',
        '}'
    ].join('\n');

    function starShaderCompiles() {
        let gl = null;
        try {
            gl = renderer.getContext();
            if (!gl) return false;
            const prologue = 'precision highp float;\n' +
                'uniform mat4 modelViewMatrix;\n' +
                'uniform mat4 projectionMatrix;\n' +
                'attribute vec3 position;\n';
            const build = (type, src) => {
                const sh = gl.createShader(type);
                if (!sh) return null;
                gl.shaderSource(sh, src);
                gl.compileShader(sh);
                if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
                    gl.deleteShader(sh);
                    return null;
                }
                return sh;
            };
            const vs = build(gl.VERTEX_SHADER, prologue + STAR_VERT);
            const fs = build(gl.FRAGMENT_SHADER, 'precision highp float;\n' + STAR_FRAG);
            if (!vs || !fs) {
                if (vs) gl.deleteShader(vs);
                if (fs) gl.deleteShader(fs);
                return false;
            }
            const prog = gl.createProgram();
            gl.attachShader(prog, vs);
            gl.attachShader(prog, fs);
            gl.linkProgram(prog);
            const ok = !!gl.getProgramParameter(prog, gl.LINK_STATUS);
            gl.deleteProgram(prog);
            gl.deleteShader(vs);
            gl.deleteShader(fs);
            return ok;
        } catch (e) {
            return false;
        }
    }

    const useStarShader = starShaderCompiles();

    const _bufferSize = new THREE.Vector2();
    function currentPointScale() {
        try {
            renderer.getDrawingBufferSize(_bufferSize);
            if (_bufferSize.y > 0) return _bufferSize.y * 0.5;
        } catch (e) {}
        return (window.innerHeight || 800) * 0.5;
    }

    function makeStarMaterial(profile) {
        if (!useStarShader) {
            return new THREE.PointsMaterial({
                color: 0xffffff,
                map: SQUARE_SPRITE,
                size: profile.baseSize,
                transparent: true,
                opacity: 0.95 * profile.bright * birthLevel,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                sizeAttenuation: true
            });
        }
        return new THREE.ShaderMaterial({
            uniforms: {
                uTime: { value: 0 },
                uScale: { value: currentPointScale() },
                uSizeScale: { value: 1 },
                uOpacity: { value: 0.95 * profile.bright },
                uBirth: { value: birthLevel },
                uBirthOrigin: { value: birthOrigin },
                uTwinkle: { value: profile.twinkleAmp },
                uTintMix: { value: profile.tint },
                uRing: { value: profile.ring || 0 },
                uBase: { value: new THREE.Color(0xffffff) }
            },
            vertexShader: STAR_VERT,
            fragmentShader: STAR_FRAG,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: true
        });
    }

    function createStarShell(name) {
        const profile = SHELL_PROFILES[name];
        const counts = computeShellCounts();
        const count = counts[name];

        const shell = {
            name,
            profile,
            count,
            bounds: computeShellBounds(profile.depthZ),
            geometry: new THREE.BufferGeometry(),
            vertices: new Float32Array(count * 3),
            speeds: new Float32Array(count)
        };
        if (useStarShader) {
            shell.sizes  = new Float32Array(count);
            shell.phases = new Float32Array(count);
            shell.rates  = new Float32Array(count);
            shell.alphas = new Float32Array(count);
            shell.tints  = new Float32Array(count * 3);
        }

        fillShellVertices(shell);

        shell.material = makeStarMaterial(profile);
        shell.points = new THREE.Points(shell.geometry, shell.material);
        shell.points.frustumCulled = false;
        scene.add(shell.points);
        return shell;
    }

    function regenerateShell(shell) {
        const counts = computeShellCounts();
        const newCount = counts[shell.name];
        shell.bounds = computeShellBounds(shell.profile.depthZ);
        if (newCount !== shell.count) {
            shell.geometry.dispose();
            shell.count = newCount;
            shell.vertices = new Float32Array(newCount * 3);
            shell.speeds = new Float32Array(newCount);
            if (useStarShader) {
                shell.sizes  = new Float32Array(newCount);
                shell.phases = new Float32Array(newCount);
                shell.rates  = new Float32Array(newCount);
                shell.alphas = new Float32Array(newCount);
                shell.tints  = new Float32Array(newCount * 3);
            }
        }
        fillShellVertices(shell);
    }

    const nearShell = createStarShell('near');
    const mainShell = createStarShell('main');
    const farShell  = createStarShell('far');
    const heroShell = createStarShell('hero');
    const fieldShells = [nearShell, mainShell, farShell];
    const allShells   = [nearShell, mainShell, farShell, heroShell];

    function setShellUniform(shell, key, value) {
        if (!useStarShader) return;
        const u = shell.material.uniforms[key];
        if (u) u.value = value;
    }

    camera.position.z = 1000;

    const NEBULA_DEPTH = 3200;
    const nebulaMesh = !useStarShader ? null : (function () {
        const tanV = Math.tan(THREE.MathUtils.degToRad(FOV_DEG / 2));
        const height = 2 * NEBULA_DEPTH * tanV * 1.6;
        const geo = new THREE.PlaneGeometry(height * 2.6, height);
        const mat = new THREE.ShaderMaterial({
            uniforms: {
                uOpacity: { value: 0.42 },
                uTop: { value: new THREE.Color(0x0b0f1a) },
                uBottom: { value: new THREE.Color(0x000000) }
            },
            vertexShader: [
                "varying vec2 vUv;",
                "void main() {",
                "  vUv = uv;",
                "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
                "}"
            ].join(String.fromCharCode(10)),
            fragmentShader: [
                "uniform float uOpacity;",
                "uniform vec3 uTop;",
                "uniform vec3 uBottom;",
                "varying vec2 vUv;",
                "void main() {",
                "  vec2 p = vUv - 0.5;",
                "  float fall = 1.0 - smoothstep(0.0, 0.62, length(p * vec2(0.62, 1.0)));",
                "  vec3 col = mix(uBottom, uTop, fall);",
                "  gl_FragColor = vec4(col, fall * uOpacity);",
                "}"
            ].join(String.fromCharCode(10)),
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.z = -NEBULA_DEPTH;
        mesh.renderOrder = -10;
        mesh.frustumCulled = false;
        camera.add(mesh);
        return mesh;
    })();

    const METEOR_COUNT = 3;
    const METEOR_TRAIL = 26;
    const METEOR_DEPTH = 1100;
    const meteorTotal = METEOR_COUNT * METEOR_TRAIL;
    const meteorGeometry = new THREE.BufferGeometry();
    const meteorPositions = new Float32Array(meteorTotal * 3);
    const meteorSizes = new Float32Array(meteorTotal);
    const meteorPhases = new Float32Array(meteorTotal);
    const meteorRates = new Float32Array(meteorTotal);
    const meteorAlphas = new Float32Array(meteorTotal);
    const meteorTints = new Float32Array(meteorTotal * 3);
    const meteors = [];
    let meteorBounds = { x: 1200, y: 800 };

    function updateMeteorBounds() {
        const tanV = Math.tan(THREE.MathUtils.degToRad(FOV_DEG / 2));
        const aspect = Math.max(0.4, window.innerWidth / Math.max(1, window.innerHeight));
        meteorBounds.y = METEOR_DEPTH * tanV;
        meteorBounds.x = meteorBounds.y * aspect;
    }

    function scheduleMeteor(m, now) {
        m.active = false;
        m.next = now + 5 + Math.random() * 16;
    }

    function launchMeteor(m) {
        const fromLeft = Math.random() < 0.5;
        m.x = fromLeft ? -meteorBounds.x * 1.25 : meteorBounds.x * 1.25;
        m.y = (Math.random() * 1.1 - 0.15) * meteorBounds.y;
        const speed = (meteorBounds.x * 2.35) / (0.9 + Math.random() * 0.7);
        const angle = (fromLeft ? -0.34 : Math.PI + 0.34) + (Math.random() - 0.5) * 0.24;
        m.vx = Math.cos(angle) * speed;
        m.vy = Math.sin(angle) * speed;
        m.spacing = (meteorBounds.x * 0.012) + Math.random() * (meteorBounds.x * 0.010);
        m.head = 5.5 + Math.random() * 3.5;
        m.life = 0;
        m.max = 1.5 + Math.random() * 0.9;
        m.active = true;
    }

    (function initMeteors() {
        updateMeteorBounds();
        const now = 0;
        for (let i = 0; i < METEOR_COUNT; i++) {
            const m = {
                base: i * METEOR_TRAIL,
                active: false, next: 0,
                x: 0, y: 0, vx: 0, vy: 0,
                spacing: 6, head: 3, life: 0, max: 1
            };
            scheduleMeteor(m, now + i * 4);
            meteors.push(m);
        }
        for (let i = 0; i < meteorTotal; i++) {
            const t = (i % METEOR_TRAIL) / (METEOR_TRAIL - 1);
            meteorSizes[i] = 1;
            meteorPhases[i] = Math.PI / 2;
            meteorRates[i] = 0;
            meteorAlphas[i] = 0;
            meteorTints[i * 3]     = 1.0;
            meteorTints[i * 3 + 1] = 0.97 - t * 0.05;
            meteorTints[i * 3 + 2] = 0.92 - t * 0.10;
            meteorPositions[i * 3 + 2] = -METEOR_DEPTH;
        }
        meteorGeometry.setAttribute('position', new THREE.BufferAttribute(meteorPositions, 3));
        meteorGeometry.setAttribute('aSize', new THREE.BufferAttribute(meteorSizes, 1));
        meteorGeometry.setAttribute('aPhase', new THREE.BufferAttribute(meteorPhases, 1));
        meteorGeometry.setAttribute('aRate', new THREE.BufferAttribute(meteorRates, 1));
        meteorGeometry.setAttribute('aAlpha', new THREE.BufferAttribute(meteorAlphas, 1));
        meteorGeometry.setAttribute('aTint', new THREE.BufferAttribute(meteorTints, 3));
    })();

    const meteorMaterial = useStarShader
        ? new THREE.ShaderMaterial({
            uniforms: {
                uTime: { value: 0 },
                uScale: { value: currentPointScale() },
                uSizeScale: { value: 1 },
                uOpacity: { value: 1 },
                uBirth: { value: birthLevel },
                uBirthOrigin: { value: birthOrigin },
                uTwinkle: { value: 0 },
                uTintMix: { value: 1 },
                uRing: { value: 0 },
                uBase: { value: new THREE.Color(0xffffff) }
            },
            vertexShader: STAR_VERT,
            fragmentShader: STAR_FRAG,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: false
        })
        : null;

    const meteorPoints = meteorMaterial ? new THREE.Points(meteorGeometry, meteorMaterial) : null;
    if (meteorPoints) {
        meteorPoints.frustumCulled = false;
        meteorPoints.renderOrder = 5;
        camera.add(meteorPoints);
    }

    function updateMeteors(dt, elapsed) {
        if (!meteorPoints) return;
        let touched = false;
        for (let i = 0; i < meteors.length; i++) {
            const m = meteors[i];
            const base = m.base;

            if (!m.active) {
                if (elapsed >= m.next) {
                    launchMeteor(m);
                } else {
                    continue;
                }
            }

            m.x += m.vx * dt;
            m.y += m.vy * dt;
            m.life += dt;

            const past = m.life / m.max;
            const outside = Math.abs(m.x) > meteorBounds.x * 1.6 ||
                            Math.abs(m.y) > meteorBounds.y * 1.8;
            if (past >= 1 || outside) {
                for (let k = 0; k < METEOR_TRAIL; k++) meteorAlphas[base + k] = 0;
                scheduleMeteor(m, elapsed);
                touched = true;
                continue;
            }

            const fade = past < 0.2 ? past / 0.2 : (past > 0.67 ? (1 - past) / 0.33 : 1);
            const norm = Math.hypot(m.vx, m.vy) || 1;
            const ux = m.vx / norm;
            const uy = m.vy / norm;

            for (let k = 0; k < METEOR_TRAIL; k++) {
                const idx = base + k;
                const t = k / (METEOR_TRAIL - 1);
                meteorPositions[idx * 3]     = m.x - ux * m.spacing * k;
                meteorPositions[idx * 3 + 1] = m.y - uy * m.spacing * k;
                meteorPositions[idx * 3 + 2] = -METEOR_DEPTH;
                const taper = Math.pow(1 - t, 2.6);
                meteorSizes[idx] = m.head * (0.28 + taper * 0.72);
                meteorAlphas[idx] = fade * taper;
            }
            touched = true;
        }
        if (touched) {
            meteorGeometry.attributes.position.needsUpdate = true;
            meteorGeometry.attributes.aSize.needsUpdate = true;
            meteorGeometry.attributes.aAlpha.needsUpdate = true;
        }
    }

    window.addEventListener('starfieldFreeze', (event) => {
        starfieldFrozen = !!(event.detail && event.detail.frozen);
        if (starfieldFrozen) {
            gsap.killTweensOf(camera);
            gsap.killTweensOf(camera.position);
            gsap.killTweensOf(camera.rotation);
            gsap.killTweensOf(pointLight.position);
            for (const shell of allShells) {
                gsap.killTweensOf(shell.points.rotation);
            }
        }
    });

    let themeIsLight = document.body.classList.contains('light-theme');
    let themeOverride = null;

    function applyTheme(light) {
        themeIsLight = light;
        paintTheme(themeOverride === null ? light : themeOverride);
    }

    function paintTheme(light) {
        for (const shell of allShells) {
            const darkColor = shell.name === 'hero' ? 0x1a1a1a : 0x222222;
            shell.material.blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
            if (useStarShader) {
                shell.material.uniforms.uBase.value.setHex(light ? darkColor : 0xffffff);
                shell.material.uniforms.uTintMix.value = light
                    ? shell.profile.tint * 0.25
                    : shell.profile.tint;
            } else {
                shell.material.color.setHex(light ? darkColor : 0xffffff);
            }
            shell.material.needsUpdate = true;
        }

        if (meteorMaterial) {
            meteorMaterial.uniforms.uBase.value.setHex(light ? 0x1a1a1a : 0xffffff);
            meteorMaterial.blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
            meteorMaterial.needsUpdate = true;
        }

        if (nebulaMesh) {
            nebulaMesh.visible = !light;
            nebulaMesh.material.uniforms.uOpacity.value = 0.42 * birthLevel;
        }

        pointLight.color.setHex(light ? 0x222222 : 0xffffff);
    }

    window.addEventListener('themeChanged', (e) => {
        applyTheme(!!(e.detail && e.detail.light));
    });

    if (themeIsLight) applyTheme(true);

    let resizeTimeout = null;
    window.addEventListener('resize', () => {
        renderer.setSize(window.innerWidth, window.innerHeight);
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();

        const scale = currentPointScale();
        for (const shell of allShells) setShellUniform(shell, 'uScale', scale);
        if (meteorMaterial) meteorMaterial.uniforms.uScale.value = scale;
        updateMeteorBounds();

        if (resizeTimeout) clearTimeout(resizeTimeout);
        resizeTimeout = setTimeout(() => {
            resizeTimeout = null;
            for (const shell of allShells) regenerateShell(shell);
        }, 180);
    });

    let mouseX = 0, mouseY = 0;
    let targetMouseX = 0, targetMouseY = 0;
    let velocityX = 0, velocityY = 0;
    const acceleration = 0.002;

    let shockwaveTime = 0;

    let warpBurstIntensity = 0;

    function triggerWarpBurst() {
        warpBurstIntensity = 1.0;
        const decay = () => {
            warpBurstIntensity *= 0.94;
            if (warpBurstIntensity < 0.01) {
                warpBurstIntensity = 0;
                return;
            }
            requestAnimationFrame(decay);
        };
        requestAnimationFrame(decay);
    }

    function isTouchDevice() {
        return (
            ('ontouchstart' in window) ||
            (typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 0) ||
            window.matchMedia('(pointer: coarse)').matches
        );
    }

    function setupMouseControl() {
        window.addEventListener('mousemove', (event) => {
            targetMouseX = (event.clientX / window.innerWidth) * 2 - 1;
            targetMouseY = -(event.clientY / window.innerHeight) * 2 + 1;
        }, { passive: true });
    }

    function setupGyroControl() {
        const TILT_RANGE_DEG = 22;
        let baseBeta = null;
        let baseGamma = null;
        let attached = false;

        function currentScreenAngle() {
            if (screen.orientation && typeof screen.orientation.angle === 'number') {
                return screen.orientation.angle;
            }
            if (typeof window.orientation === 'number') {
                return window.orientation;
            }
            return 0;
        }

        function recalibrate() {
            baseBeta = null;
            baseGamma = null;
        }

        function handleOrientation(event) {
            const beta = event.beta;
            const gamma = event.gamma;
            if (beta === null || gamma === null) return;

            if (baseBeta === null) {
                baseBeta = beta;
                baseGamma = gamma;
                return;
            }

            const dBeta = beta - baseBeta;
            const dGamma = gamma - baseGamma;

            let dx, dy;
            switch (currentScreenAngle()) {
                case 90:
                    dx = -dBeta;
                    dy = dGamma;
                    break;
                case 180:
                    dx = -dGamma;
                    dy = -dBeta;
                    break;
                case 270:
                case -90:
                    dx = dBeta;
                    dy = -dGamma;
                    break;
                case 0:
                default:
                    dx = dGamma;
                    dy = dBeta;
                    break;
            }

            const nx = Math.max(-1, Math.min(1, dx / TILT_RANGE_DEG));
            const ny = Math.max(-1, Math.min(1, -dy / TILT_RANGE_DEG));

            targetMouseX = nx;
            targetMouseY = ny;
        }

        function attach() {
            if (attached) return;
            attached = true;
            window.addEventListener('deviceorientation', handleOrientation, true);
        }

        function requestAndAttach() {
            const Cls = window.DeviceOrientationEvent;
            if (Cls && typeof Cls.requestPermission === 'function') {
                Cls.requestPermission()
                    .then((state) => { if (state === 'granted') attach(); })
                    .catch(() => {  });
            } else {
                attach();
            }
        }

        if (typeof window.DeviceOrientationEvent === 'undefined') return;

        const needsPermission =
            typeof window.DeviceOrientationEvent.requestPermission === 'function';

        if (needsPermission) {
            const trigger = () => {
                document.removeEventListener('touchend', trigger);
                document.removeEventListener('click', trigger);
                requestAndAttach();
            };
            document.addEventListener('touchend', trigger, { once: true, passive: true });
            document.addEventListener('click', trigger, { once: true });
        } else {
            requestAndAttach();
        }

        if (screen.orientation && typeof screen.orientation.addEventListener === 'function') {
            screen.orientation.addEventListener('change', recalibrate);
        } else {
            window.addEventListener('orientationchange', recalibrate);
        }
    }

    function setupCameraInputControl() {
        if (isTouchDevice()) {
            setupGyroControl();
        } else {
            setupMouseControl();
        }
    }

    const _cameraLocal = new THREE.Vector3();
    function wrapShellAroundCamera(shell) {
        _cameraLocal.copy(camera.position);
        shell.points.updateMatrixWorld();
        shell.points.worldToLocal(_cameraLocal);
        const v = shell.vertices;
        const bx = shell.bounds.x;
        const by = shell.bounds.y;
        const bz = shell.bounds.z;
        const spanX = bx * 2;
        const spanY = by * 2;
        const spanZ = bz * 2;
        const cx = _cameraLocal.x;
        const cy = _cameraLocal.y;
        const cz = _cameraLocal.z;
        const jx = bx * 0.04;
        const jy = by * 0.04;
        const jz = bz * 0.04;

        for (let i = 0; i < v.length; i += 3) {
            let rx = v[i] - cx;
            let ry = v[i + 1] - cy;
            let rz = v[i + 2] - cz;

            if (rx > bx || rx < -bx) {
                rx = ((rx + bx) % spanX + spanX) % spanX - bx;
                v[i] = cx + rx;
                v[i + 1] += (Math.random() - 0.5) * jy;
                v[i + 2] += (Math.random() - 0.5) * jz;
            }
            if (ry > by || ry < -by) {
                ry = ((ry + by) % spanY + spanY) % spanY - by;
                v[i + 1] = cy + ry;
                v[i] += (Math.random() - 0.5) * jx;
                v[i + 2] += (Math.random() - 0.5) * jz;
            }
            if (rz > bz || rz < -bz) {
                rz = ((rz + bz) % spanZ + spanZ) % spanZ - bz;
                v[i + 2] = cz + rz;
                v[i] += (Math.random() - 0.5) * jx;
                v[i + 1] += (Math.random() - 0.5) * jy;
            }
        }
        shell.geometry.attributes.position.needsUpdate = true;
    }

    let hostFrame = null;
    let flight = null;

    function applyBirth(v) {
        birthLevel = Math.max(0, Math.min(1, Number(v) || 0));
        for (const shell of allShells) {
            if (useStarShader) shell.material.uniforms.uBirth.value = birthLevel;
            else shell.material.opacity = 0.95 * shell.profile.bright * birthLevel;
        }
        if (meteorMaterial) meteorMaterial.uniforms.uBirth.value = birthLevel;
        if (nebulaMesh) nebulaMesh.material.uniforms.uOpacity.value = 0.42 * birthLevel;
    }
    const TAU = Math.PI * 2;

    function nearestTurn(v) {
        return Math.round(v / TAU) * TAU;
    }

    function steerForFlight(dt) {
        const k = 1 - Math.pow(0.04, dt);
        camera.rotation.x += (0 - camera.rotation.x) * k;
        camera.rotation.y += (0 - camera.rotation.y) * k;
        camera.rotation.z += (0 - camera.rotation.z) * k;
        if (Math.abs(camera.fov - 75) > 0.01) {
            camera.fov += (75 - camera.fov) * k;
            camera.updateProjectionMatrix();
        }
        for (const shell of allShells) {
            const r = shell.points.rotation;
            r.x += (nearestTurn(r.x) - r.x) * k;
            r.y += (nearestTurn(r.y) - r.y) * k;
        }
        pointLight.position.x *= 1 - k;
        pointLight.position.y *= 1 - k;
    }

    function advanceWarp() {
        const burstMultiplier = 1 + warpBurstIntensity * 14;
        const step = 16 * burstMultiplier * (flight ? flight.speed : 1);
        for (const shell of allShells) {
            const v = shell.vertices;
            const s = shell.speeds;
            for (let i = 0; i < v.length; i += 3) {
                v[i + 2] += s[i / 3] * step;
            }
        }
    }

    function updateShells() {
        advanceWarp();
        for (const shell of allShells) {
            wrapShellAroundCamera(shell);
        }
    }

    function applyShockwaveEffect() {
        if (shockwaveTime <= 0) return;
        _cameraLocal.copy(camera.position);
        mainShell.points.updateMatrixWorld();
        mainShell.points.worldToLocal(_cameraLocal);
        const v = mainShell.vertices;
        const cx = _cameraLocal.x, cy = _cameraLocal.y;
        for (let i = 0; i < v.length; i += 3) {
            const dx = v[i] - cx;
            const dy = v[i + 1] - cy;
            const distSq = dx * dx + dy * dy;
            if (distSq < 250000) {
                const dist = Math.sqrt(distSq);
                const wave = Math.sin(shockwaveTime * 10 + dist * 0.05) * 3;
                v[i] += wave;
                v[i + 1] += wave;
            }
        }
        shockwaveTime -= 0.02;
        mainShell.geometry.attributes.position.needsUpdate = true;
    }

    function applyTwinkleEffect() {
        const time = performance.now() * 0.001;
        const burstBoost = warpBurstIntensity;

        if (!useStarShader) {
            const legacy =
                (Math.sin(time * 5) * 0.3 + Math.cos(time * 2.5) * 0.3 +
                 Math.sin(time * 8) * 0.06) *
                (Math.sin(time * 0.3) * 0.2 + 0.8);
            for (const shell of fieldShells) {
                shell.material.size = shell.profile.baseSize * (1 + legacy * 0.12) + burstBoost * 3;
                shell.material.opacity = Math.max(
                    0.55 * shell.profile.bright,
                    Math.min(1, 0.85 * shell.profile.bright + legacy * 0.18)
                );
            }
            heroShell.material.size = heroShell.profile.baseSize * (0.9 + Math.sin(time * 0.9) * 0.14) + burstBoost * 4;
            heroShell.material.opacity = Math.max(0.7, Math.min(1, 0.86 + Math.sin(time * 0.9) * 0.14));
            return;
        }

        const breath = Math.sin(time * 0.27) * 0.5 + Math.sin(time * 0.11 + 1.7) * 0.24;

        for (const shell of fieldShells) {
            setShellUniform(shell, 'uSizeScale', 1 + burstBoost * 0.55);
            setShellUniform(shell, 'uOpacity', Math.min(1,
                0.92 * shell.profile.bright + breath * 0.05 + burstBoost * 0.2));
        }

        const heroPulse = Math.sin(time * 0.55) * 0.5 + 0.5;
        setShellUniform(heroShell, 'uSizeScale', 1 + burstBoost * 0.7);
        setShellUniform(heroShell, 'uOpacity', Math.max(0.72, Math.min(1, 0.82 + heroPulse * 0.18)));
    }

    function applyHyperModeStarGlow() {
        const targetGlow = isHyperModeEnabled() ? 1 : 0;
        hyperGlowLevel += (targetGlow - hyperGlowLevel) * 0.12;

        if (!useStarShader) {
            for (const shell of fieldShells) {
                const cap = shell.profile.baseSize + 5 + shell.profile.hyperBoost * 1.4;
                shell.material.size = Math.min(cap, shell.material.size + hyperGlowLevel * shell.profile.hyperBoost);
                shell.material.opacity = Math.min(1.0, shell.material.opacity + hyperGlowLevel * 0.1);
            }
            heroShell.material.size = Math.min(24, heroShell.material.size + hyperGlowLevel * heroShell.profile.hyperBoost);
            heroShell.material.opacity = Math.min(1.0, heroShell.material.opacity + hyperGlowLevel * 0.1);
        } else if (hyperGlowLevel > 0.001) {
            for (const shell of allShells) {
                const u = shell.material.uniforms;
                u.uSizeScale.value += hyperGlowLevel * shell.profile.hyperBoost * 0.07;
                u.uOpacity.value = Math.min(1, u.uOpacity.value + hyperGlowLevel * 0.14);
            }
            if (nebulaMesh) {
                nebulaMesh.material.uniforms.uOpacity.value = 0.42 * (1 + hyperGlowLevel * 0.7);
            }
        }

        const targetIntensity = 1 + hyperGlowLevel * 0.85;
        const targetDistance = 1000 + hyperGlowLevel * 280;
        pointLight.intensity += (targetIntensity - pointLight.intensity) * 0.12;
        pointLight.distance += (targetDistance - pointLight.distance) * 0.12;
    }

    function animateStars() {
        const time = performance.now() * 0.001;

        const driftX = Math.sin(time * 0.3) * 0.001;
        const driftY = Math.cos(time * 0.25) * 0.001;

        nearShell.points.rotation.x += 0.00075 + driftX * 1.4;
        nearShell.points.rotation.y += 0.00105 + driftY * 1.4;

        mainShell.points.rotation.x += 0.0005 + driftX;
        mainShell.points.rotation.y += 0.0007 + driftY;

        farShell.points.rotation.x += 0.00018 + driftX * 0.35;
        farShell.points.rotation.y += 0.00026 + driftY * 0.35;

        heroShell.points.rotation.x += 0.00032 + driftX * 0.7;
        heroShell.points.rotation.y += 0.00045 + driftY * 0.7;
    }

    let lastMouseTweenTime = 0;
    const mouseTweenThrottle = 50;

    function applyMouseAcceleration() {
        const maxTiltX = 15;
        const maxTiltY = 15;

        velocityX += (targetMouseX - mouseX) * acceleration;
        velocityY += (targetMouseY - mouseY) * acceleration;

        velocityX *= 0.95;
        velocityY *= 0.95;

        mouseX += velocityX;
        mouseY += velocityY;

        const mouseTiltX = mouseY * maxTiltX;
        const mouseTiltY = -mouseX * maxTiltY;

        const now = performance.now();
        if (now - lastMouseTweenTime > mouseTweenThrottle) {
            lastMouseTweenTime = now;
            gsap.to(camera.rotation, {
                x: THREE.MathUtils.degToRad(mouseTiltX),
                y: THREE.MathUtils.degToRad(mouseTiltY),
                duration: 0.5,
                ease: "power2.out",
                overwrite: "auto"
            });

            gsap.to(pointLight.position, {
                x: mouseX * 100,
                y: mouseY * 100,
                duration: 0.5,
                ease: "power2.out",
                overwrite: "auto"
            });
        }
    }

    const densityProbe = new THREE.Vector3();
    const densityGridCols = 4;
    const densityGridRows = 3;

    function getDensityAwareVelocityDirection() {
        const posAttr = mainShell.geometry.getAttribute('position');
        if (!posAttr || !posAttr.array || posAttr.array.length < 3) {
            const angle = Math.random() * Math.PI * 2;
            return { x: Math.cos(angle), y: Math.sin(angle), confidence: 0 };
        }

        camera.updateMatrixWorld(true);
        mainShell.points.updateMatrixWorld(true);

        const positions = posAttr.array;
        const bins = new Float32Array(densityGridCols * densityGridRows);
        const starTotal = positions.length / 3;
        const maxSamples = 1600;
        const stride = Math.max(1, Math.ceil(starTotal / maxSamples));
        let visibleCount = 0;

        for (let starIdx = 0; starIdx < starTotal; starIdx += stride) {
            const i = starIdx * 3;
            densityProbe
                .set(positions[i], positions[i + 1], positions[i + 2])
                .applyMatrix4(mainShell.points.matrixWorld)
                .project(camera);

            const nx = densityProbe.x;
            const ny = densityProbe.y;
            const nz = densityProbe.z;

            if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) continue;
            if (nz < -1 || nz > 1 || nx < -1.1 || nx > 1.1 || ny < -1.1 || ny > 1.1) continue;

            const x01 = (nx + 1) * 0.5;
            const y01 = (1 - ny) * 0.5;

            const col = Math.min(densityGridCols - 1, Math.max(0, Math.floor(x01 * densityGridCols)));
            const row = Math.min(densityGridRows - 1, Math.max(0, Math.floor(y01 * densityGridRows)));

            bins[row * densityGridCols + col] += 1;
            visibleCount += 1;
        }

        const randomAngle = Math.random() * Math.PI * 2;
        const randomDir = { x: Math.cos(randomAngle), y: Math.sin(randomAngle) };

        if (visibleCount < 25) {
            return { x: randomDir.x, y: randomDir.y, confidence: 0 };
        }

        let maxVal = -Infinity;
        let minVal = Infinity;
        let maxIdx = 0;

        for (let i = 0; i < bins.length; i++) {
            const v = bins[i];
            if (v > maxVal) {
                maxVal = v;
                maxIdx = i;
            }
            if (v < minVal) minVal = v;
        }

        const avg = visibleCount / bins.length;
        const dominance = (maxVal - avg) / Math.max(avg, 1);
        const spread = (maxVal - minVal) / Math.max(maxVal, 1);
        let confidence = THREE.MathUtils.clamp(dominance * 0.42 + spread * 1.05, 0, 1);
        if (maxVal - minVal <= 0.35) confidence *= 0.18;

        const col = maxIdx % densityGridCols;
        const row = Math.floor(maxIdx / densityGridCols);
        let tx = ((col + 0.5) / densityGridCols - 0.5) * 2;
        let ty = (0.5 - (row + 0.5) / densityGridRows) * 2;

        const tLen = Math.hypot(tx, ty);
        if (tLen < 0.08) {
            return { x: randomDir.x, y: randomDir.y, confidence: 0 };
        }

        tx /= tLen;
        ty /= tLen;

        const randomWeight = THREE.MathUtils.clamp(0.84 - confidence * 0.76, 0.08, 0.84);
        let bx = tx * (1 - randomWeight) + randomDir.x * randomWeight;
        let by = ty * (1 - randomWeight) + randomDir.y * randomWeight;

        const blendedLen = Math.hypot(bx, by) || 1;
        bx /= blendedLen;
        by /= blendedLen;

        return { x: bx, y: by, confidence };
    }

let orbitalHandedness = Math.random() < 0.5 ? 1 : -1;

function switchCameraPosition() {
    if (starfieldFrozen) return;

    const hyper = isHyperModeEnabled();
    const profile = hyper
        ? {
            travelBase: 430,
            travelBoost: 720,
            scatterX: 480,
            scatterY: 360,
            zBase: 960,
            zJitter: 700,
            zBoost: 260,
            rotationBiasDiv: 13,
            rotationRandDiv: 4.9,
            zoomMin: 40,
            zoomRange: 30,
            zoomDuration: 0.52,
            zoomEase: "power3.in",
            moveDuration: 1.45,
            moveEase: "power4.inOut",
            positionWobbleX: 0.3,
            positionWobbleY: 0.2,
            rotationDuration: 1.45,
            rotationEase: "power4.inOut",
            rotationWobble: 0.0022,
            starRollRange: 0.74,
            starRollDuration: 1.28,
            starRollEase: "power3.inOut",
            returnDuration: 0.95,
            returnEase: "power4.out",
            returnOverlap: "-=0.82",
            orbitalBiasDeg: 18
        }
        : {
            travelBase: 370,
            travelBoost: 610,
            scatterX: 410,
            scatterY: 310,
            zBase: 940,
            zJitter: 580,
            zBoost: 190,
            rotationBiasDiv: 15,
            rotationRandDiv: 6.4,
            zoomMin: 46,
            zoomRange: 20,
            zoomDuration: 0.72,
            zoomEase: "power3.inOut",
            moveDuration: 2.1,
            moveEase: "power2.inOut",
            positionWobbleX: 0.17,
            positionWobbleY: 0.11,
            rotationDuration: 2.1,
            rotationEase: "power2.inOut",
            rotationWobble: 0.0013,
            starRollRange: 0.48,
            starRollDuration: 1.9,
            starRollEase: "power2.inOut",
            returnDuration: 1.32,
            returnEase: "power3.out",
            returnOverlap: "-=1.02",
            orbitalBiasDeg: 14
        };

    const smartDir = getDensityAwareVelocityDirection();

    const biasRad = THREE.MathUtils.degToRad(profile.orbitalBiasDeg) * orbitalHandedness;
    const cosB = Math.cos(biasRad);
    const sinB = Math.sin(biasRad);
    const dirX = smartDir.x * cosB - smartDir.y * sinB;
    const dirY = smartDir.x * sinB + smartDir.y * cosB;
    if (Math.random() < 0.22) orbitalHandedness = -orbitalHandedness;

    const directionalTravel = profile.travelBase + smartDir.confidence * profile.travelBoost;
    const randomScatterX = (Math.random() - 0.5) * profile.scatterX;
    const randomScatterY = (Math.random() - 0.5) * profile.scatterY;

    const targetX = camera.position.x + dirX * directionalTravel + randomScatterX;
    const targetY = camera.position.y + dirY * directionalTravel + randomScatterY;
    const targetZ = profile.zBase + (Math.random() - 0.5) * profile.zJitter + smartDir.confidence * profile.zBoost;

    const rotationBias = smartDir.confidence * (Math.PI / profile.rotationBiasDiv);
    const randomRotationX = (Math.random() - 0.5) * Math.PI / profile.rotationRandDiv - dirY * rotationBias;
    const randomRotationY = (Math.random() - 0.5) * Math.PI / profile.rotationRandDiv + dirX * rotationBias;

    const zoomInFOV = Math.random() * profile.zoomRange + profile.zoomMin;
    const originalFOV = camera.fov;

    triggerWarpBurst();
    shockwaveTime = 1.0;

    const tl = gsap.timeline();

    tl.to(camera, {
        fov: zoomInFOV,
        duration: profile.zoomDuration,
        ease: profile.zoomEase,
        onUpdate: () => camera.updateProjectionMatrix()
    });

    tl.to(camera.position, {
        x: targetX,
        y: targetY,
        z: targetZ,
        duration: profile.moveDuration,
        ease: profile.moveEase,
        onUpdate: () => {
            camera.position.x += Math.sin(performance.now() * 0.002) * profile.positionWobbleX;
            camera.position.y += Math.cos(performance.now() * 0.0015) * profile.positionWobbleY;
        }
    }, 0);

    tl.to(camera.rotation, {
        x: randomRotationX,
        y: randomRotationY,
        duration: profile.rotationDuration,
        ease: profile.rotationEase,
        onUpdate: () => {
            camera.rotation.x += Math.sin(performance.now() * 0.001) * profile.rotationWobble;
            camera.rotation.y += Math.cos(performance.now() * 0.001) * profile.rotationWobble;
        }
    }, 0);

    const rollZ = (Math.random() - 0.5) * profile.starRollRange;
    tl.to(nearShell.points.rotation, { z: nearShell.points.rotation.z + rollZ * 1.15, duration: profile.starRollDuration, ease: profile.starRollEase }, 0);
    tl.to(mainShell.points.rotation, { z: mainShell.points.rotation.z + rollZ,        duration: profile.starRollDuration, ease: profile.starRollEase }, 0);
    tl.to(farShell.points.rotation,  { z: farShell.points.rotation.z  + rollZ * 0.55, duration: profile.starRollDuration, ease: profile.starRollEase }, 0);
    tl.to(heroShell.points.rotation, { z: heroShell.points.rotation.z + rollZ * 0.85, duration: profile.starRollDuration, ease: profile.starRollEase }, 0);

    tl.to(camera, {
        fov: originalFOV,
        duration: profile.returnDuration,
        ease: profile.returnEase,
        onUpdate: () => camera.updateProjectionMatrix()
    }, profile.returnOverlap);
}

    window.addEventListener('sectionChanged', () => {
        if (!starfieldFrozen && !flight) {
            switchCameraPosition();
        }
    });

document.addEventListener('keydown', (event) => {
    if (starfieldFrozen || flight) return;
    if (event.ctrlKey && event.shiftKey) {
        if (['Digit5', 'Digit6', 'Digit7', 'Digit8'].includes(event.code)) {
            event.preventDefault();
            switchCameraPosition();
        }
    }
});

    let lastFrameTime = performance.now();
    let shaderClock = 0;

    function render() {
        const now = performance.now();
        const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
        lastFrameTime = now;

        if (!starfieldFrozen || flight) {
            shaderClock += dt;

            if (flight) {
                steerForFlight(dt);
            } else {
                applyMouseAcceleration();
                animateStars();
            }
            updateShells();
            applyShockwaveEffect();
            applyTwinkleEffect();
            applyHyperModeStarGlow();
            updateMeteors(dt, shaderClock);

            if (useStarShader) {
                for (const shell of allShells) shell.material.uniforms.uTime.value = shaderClock;
                if (meteorMaterial) meteorMaterial.uniforms.uTime.value = shaderClock;
            }
        }

        if (hostFrame) {
            try {
                hostFrame(now);
            } catch (err) {
                hostFrame = null;
                renderer.render(scene, camera);
            }
        } else {
            renderer.render(scene, camera);
        }
        requestAnimationFrame(render);
    }

    function refreshPointScale() {
        const scale = currentPointScale();
        for (const shell of allShells) setShellUniform(shell, 'uScale', scale);
        if (meteorMaterial) meteorMaterial.uniforms.uScale.value = scale;
    }

    const starfieldHost = {
        THREE,
        renderer,
        scene,
        camera,
        canvas,
        attach(frameFn) {
            hostFrame = typeof frameFn === 'function' ? frameFn : null;
        },
        detach() {
            hostFrame = null;
        },
        setFlight(cfg) {
            if (cfg && !flight) {
                gsap.killTweensOf(camera);
                gsap.killTweensOf(camera.position);
                gsap.killTweensOf(camera.rotation);
                gsap.killTweensOf(pointLight.position);
                for (const shell of allShells) gsap.killTweensOf(shell.points.rotation);
            }
            flight = cfg ? { speed: Math.max(0, Number(cfg.speed) || 1) } : null;
        },
        warpBurst() {
            triggerWarpBurst();
            shockwaveTime = 1.0;
        },
        setBirth: applyBirth,
        setBirthOrigin(x, y) {
            birthOrigin.set(Number(x) || 0, Number(y) || 0);
        },
        getBirth: () => birthLevel,
        hasBirth: () => useStarShader,
        setThemeOverride(light) {
            themeOverride = light === null || light === undefined ? null : !!light;
            paintTheme(themeOverride === null ? themeIsLight : themeOverride);
        },
        refreshPointScale,
        restoreRenderer() {
            renderer.setRenderTarget(null);
            renderer.toneMapping = THREE.NoToneMapping;
            renderer.toneMappingExposure = 1;
            renderer.outputColorSpace = THREE.SRGBColorSpace;
            renderer.setClearColor(0x000000, 0);
            renderer.autoClear = true;
            renderer.setPixelRatio(window.devicePixelRatio);
            renderer.setSize(window.innerWidth, window.innerHeight);
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
            refreshPointScale();
        },
        isFrozen: () => starfieldFrozen
    };
    try {
        Object.defineProperty(window, '__suryaStarfield', { value: Object.freeze(starfieldHost), configurable: true });
    } catch (e) {
        window.__suryaStarfield = starfieldHost;
    }

    setupCameraInputControl();
    if (!starfieldFrozen) {
        switchCameraPosition();
    }
    render();

    }

});
