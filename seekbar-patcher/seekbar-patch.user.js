// ==UserScript==
// @name         Twitch Seekbar Patcher
// @namespace    https://github.com/pixeltris/TwitchAdSolutions
// @version      6.0.0
// @description  Enable native seekbar on all Twitch streams by patching GraphQL responses
// @author       TwitchAdSolutions
// @match        *://*.twitch.tv/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    const config = {
        debug: true,
        version: '6.0.0'
    };

    const log = (...args) => {
        if (config.debug) {
            const message = args.map(arg => {
                if (typeof arg === 'object') {
                    return JSON.stringify(arg);
                }
                return String(arg);
            }).join(' ');
            console.log(`[Seekbar Patcher v${config.version}] ${message}`);
        }
    };

    const logSuccess = (msg) => {
        console.log(`%c[Seekbar Patcher v${config.version}] ✓ ${msg}`, 'color: green; font-weight: bold;');
    };


    // ==========================================
    // Patch GraphQL responses to enable seekbar
    // ==========================================

    const originalFetch = window.fetch;
    let graphqlCallCount = 0;
    let requestedOperations = new Set();

    window.fetch = function(...args) {
        const url = typeof args[0] === 'string' ? args[0] : args[0]?.url;

        // Intercept GraphQL requests to gql.twitch.tv
        if (url && url.includes('gql.twitch.tv')) {
            graphqlCallCount++;

            // Log request body to see what operations are being requested
            const requestBody = args[1]?.body;
            let operations = [];
            if (requestBody) {
                try {
                    const parsed = JSON.parse(requestBody);
                    if (Array.isArray(parsed)) {
                        operations = parsed.map(op => op.operationName);
                    } else {
                        operations = [parsed.operationName];
                    }
                } catch (e) {}
            }

            // Track operations for debugging
            operations.forEach(op => requestedOperations.add(op));

            return originalFetch.apply(this, args)
                .then((response) => {
                    // Intercept the .json() method to patch responses
                    const originalJson = response.json.bind(response);
                    let patchedData = null;

                    response.json = async function() {
                        // If we already patched it, return the patched version
                        if (patchedData !== null) {
                            return patchedData;
                        }

                        try {
                            // Get original data
                            const data = await originalJson();
                            log(`[GraphQL Response] Type: ${Array.isArray(data) ? 'batch (' + data.length + ' items)' : 'single'}`);

                            // Check if this is a GraphQL response with data
                            if (data && typeof data === 'object') {
                                // PATCH: Ensure seekbar is enabled
                                // Handle batch responses (array of responses)
                                if (Array.isArray(data)) {
                                    for (let i = 0; i < data.length; i++) {
                                        const result = patchResponseForSeekbar(data[i]);
                                        if (result === 'INJECT_VOD_SEEKBAR') {
                                            // Inject VideoPlayer_VODSeekbar into this batch
                                            data.push({
                                                data: {
                                                    video: {
                                                        id: '0',
                                                        lengthSeconds: 86400,
                                                        muteInfo: {
                                                            mutedSegmentConnection: null,
                                                            __typename: 'VideoMuteInfo'
                                                        },
                                                        __typename: 'Video'
                                                    }
                                                },
                                                extensions: {
                                                    operationName: 'VideoPlayer_VODSeekbar',
                                                    durationMilliseconds: 0,
                                                    requestID: 'seekbar-patcher-injected'
                                                }
                                            });
                                            logSuccess('✅ Injected fake VideoPlayer_VODSeekbar response with lengthSeconds to enable seekbar');
                                            vodSeekbarInjected = true;
                                        }
                                    }
                                } else {
                                    // Single response - still process it for patches
                                    const result = patchResponseForSeekbar(data);
                                    if (result === 'INJECT_VOD_SEEKBAR' && !vodSeekbarInjected) {
                                        // For single responses with VideoPlayerStatusOverlayChannel,
                                        // we need to patch it differently since we can't add to an array
                                        // Instead, ensure it has seekable video metadata
                                        if (!data.data) {
                                            data.data = {};
                                        }
                                        if (!data.data.video) {
                                            data.data.video = {
                                                id: '0',
                                                lengthSeconds: 86400,
                                                muteInfo: {
                                                    mutedSegmentConnection: null,
                                                    __typename: 'VideoMuteInfo'
                                                },
                                                __typename: 'Video'
                                            };
                                            logSuccess('✅ Injected video metadata into VideoPlayerStatusOverlayChannel for seekbar');
                                            vodSeekbarInjected = true;
                                        }
                                    }
                                }
                            }

                            // Cache the (possibly patched) data
                            patchedData = data;
                            return data;
                        } catch (error) {
                            log(`[#${graphqlCallCount}] Error: ${error.message}`);
                            throw error;
                        }
                    };

                    return response;
                });
        }

        return originalFetch.apply(this, args);
    };


    // Track if we've already injected VODSeekbar
    let vodSeekbarInjected = false;

    function patchResponseForSeekbar(responseItem) {
        if (!responseItem || typeof responseItem !== 'object') {
            return false;
        }

        const operationName = responseItem?.extensions?.operationName;

        // Debug: log VideoPlayerStatusOverlayChannel when found
        if (operationName === 'VideoPlayerStatusOverlayChannel') {
            logSuccess(`✓ Processing VideoPlayerStatusOverlayChannel response`);
        }

        let modified = false;

        // CRITICAL: Patch VideoPlayer_VODSeekbar to always return valid video data
        if (operationName === 'VideoPlayer_VODSeekbar') {
            vodSeekbarInjected = true;
            log(`Found VideoPlayer_VODSeekbar operation, current data:`, JSON.stringify(responseItem.data).substring(0, 200));
            if (!responseItem.data) {
                responseItem.data = {};
            }
            if (!responseItem.data.video) {
                // Create fake video data with seekable duration
                responseItem.data.video = {
                    id: '0',
                    lengthSeconds: 86400,  // 24 hours - makes stream seekable
                    muteInfo: {
                        mutedSegmentConnection: null,
                        __typename: 'VideoMuteInfo'
                    },
                    __typename: 'Video'
                };
                logSuccess('✅ Injected VideoPlayer_VODSeekbar video data');
                modified = true;
            } else if (responseItem.data.video && !responseItem.data.video.lengthSeconds) {
                // Ensure lengthSeconds exists
                responseItem.data.video.lengthSeconds = 86400;
                logSuccess('✅ Set lengthSeconds to enable seekbar');
                modified = true;
            } else {
                log(`VideoPlayer_VODSeekbar already has video data with lengthSeconds:`, responseItem.data.video.lengthSeconds);
            }
        }

        // For VideoPlayerStatusOverlayChannel (appears on all streams), inject VODSeekbar if not already done
        if (operationName === 'VideoPlayerStatusOverlayChannel') {
            if (!vodSeekbarInjected) {
                log(`Found VideoPlayerStatusOverlayChannel - triggering VODSeekbar injection`);
                // We'll inject it into the batch array in the calling function
                modified = 'INJECT_VOD_SEEKBAR';
            } else {
                log(`Found VideoPlayerStatusOverlayChannel but VODSeekbar already injected`);
            }
        }

        // Patch other operations that might control seekbar
        if (['VideoPlayerStreamMetadata', 'UseLiveBroadcast', 'StreamMetadata', 'ContentPolicyPropertiesQuery'].includes(operationName)) {
            // Recursively patch for seekbar-enabling fields
            if (patchGraphQLData(responseItem.data || responseItem, 0)) {
                logSuccess(`✅ Patched ${operationName} for seekbar`);
                modified = true;
            }
        } else if (!modified) {
            // For other operations, still patch but don't log success
            if (patchGraphQLData(responseItem.data || responseItem, 0)) {
                modified = true;
            }
        }

        return modified;
    }

    function patchGraphQLData(obj, depth = 0) {
        if (!obj || typeof obj !== 'object' || depth > 20) {
            return false;
        }

        let modified = false;

        // Look for stream/broadcast/video configuration objects
        for (const key in obj) {
            if (!obj.hasOwnProperty(key)) continue;

            const value = obj[key];

            // Check for seekbar/DVR related fields
            if (key === 'restrictedNetworking' && value === true) {
                obj[key] = false;
                modified = true;
            }

            if (key === 'isLiveDVR' && value === false) {
                obj[key] = true;
                modified = true;
            }

            if (key === 'canSeek' && value === false) {
                obj[key] = true;
                modified = true;
            }

            if (key === 'seekable' && value === false) {
                obj[key] = true;
                modified = true;
            }

            if (key === 'canFastForward' && value === false) {
                obj[key] = true;
                modified = true;
            }

            // Recursively patch nested objects
            if (typeof value === 'object' && value !== null) {
                if (patchGraphQLData(value, depth + 1)) {
                    modified = true;
                }
            }

            // Handle arrays
            if (Array.isArray(value)) {
                for (let item of value) {
                    if (typeof item === 'object' && item !== null) {
                        if (patchGraphQLData(item, depth + 1)) {
                            modified = true;
                        }
                    }
                }
            }
        }

        return modified;
    }

    // ==========================================
    // Startup
    // ==========================================

    // Export function to see what operations are being requested
    window.seekbarPatcherGetOperations = () => {
        console.log('=== GraphQL Operations Requested ===');
        const ops = Array.from(requestedOperations).sort();
        ops.forEach(op => console.log(`  - ${op}`));
        console.log(`Total: ${ops.length} unique operations`);
        return ops;
    };

    console.log(`%c[Seekbar Patcher v${config.version}] Loaded!`, 'color: blue; font-size: 14px; font-weight: bold;');
    logSuccess('Seeking native seekbar on Twitch streams');
    log('Run window.seekbarPatcherGetOperations() in console to see what operations are requested');
})();
