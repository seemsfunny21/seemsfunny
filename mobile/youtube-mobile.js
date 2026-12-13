/* ==========================================================================
   ▶️ PEGASUS MODULE: YouTube LINKS (v1.1)
   Protocol: Thumbnail library with compact title overlay.
   ========================================================================== */

(function() {
    const YouTube_DATA_KEY = 'pegasus_youtube_v1';

    function escapeHTML(value) {
        return String(value || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function normalizeYouTubeUrl(rawUrl) {
        const input = String(rawUrl || '').trim();
        if (!input) return null;

        const withProtocol = /^https?:\/\//i.test(input) ? input : `https://${input}`;

        try {
            const url = new URL(withProtocol);
            const hostname = url.hostname.replace(/^www\./i, '').toLowerCase();
            const isYouTube = hostname === 'youtube.com' || hostname === 'm.youtube.com' || hostname === 'music.youtube.com' || hostname === 'youtu.be';
            if (!isYouTube) return null;

            let videoId = '';

            if (hostname === 'youtu.be') {
                videoId = url.pathname.split('/').filter(Boolean)[0] || '';
            } else if (url.pathname === '/watch') {
                videoId = url.searchParams.get('v') || '';
            } else {
                const parts = url.pathname.split('/').filter(Boolean);
                const markerIndex = parts.findIndex(part => ['shorts', 'embed', 'live'].includes(part.toLowerCase()));
                if (markerIndex !== -1 && parts[markerIndex + 1]) {
                    videoId = parts[markerIndex + 1];
                }
            }

            videoId = String(videoId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20);
            if (!/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) return null;

            return {
                videoId,
                url: `https://www.youtube.com/watch?v=${videoId}`,
                thumb: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`
            };
        } catch (e) {
            return null;
        }
    }

    const KNOWN_YouTube_TITLES = {
        zH8EDN9lPFM: 'Eminem, Snoop Dogg, 50 Cent, Ice Cube, Dr.Dre, 2Pac vibes - Hard To Kill | Old School Rap Mixtape17'
    };

    function getFallbackTitle(videoId) {
        return KNOWN_YouTube_TITLES[videoId] || `YouTube • ${videoId}`;
    }

    function compactTitle(value) {
        const title = String(value || '').replace(/\s+/g, ' ').trim();
        if (!title) return '';
        return title.length > 86 ? `${title.slice(0, 83).trim()}…` : title;
    }

    async function fetchYouTubeTitle(entry) {
        if (!entry?.url || !entry?.videoId) return '';
        if (entry.title && !/^YouTube • /.test(entry.title)) return entry.title;

        if (KNOWN_YouTube_TITLES[entry.videoId]) return KNOWN_YouTube_TITLES[entry.videoId];

        const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(entry.url)}&format=json`;
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 5500);

        try {
            const response = await fetch(endpoint, {
                method: 'GET',
                mode: 'cors',
                cache: 'no-store',
                signal: controller.signal
            });
            if (!response.ok) throw new Error(`YouTube title fetch failed: ${response.status}`);
            const data = await response.json();
            return String(data?.title || '').trim();
        } catch (e) {
            return '';
        } finally {
            window.clearTimeout(timeout);
        }
    }

    function updateEntryTitle(videoId, title) {
        const cleanTitle = compactTitle(title);
        if (!videoId || !cleanTitle) return false;

        const entries = loadEntries();
        let changed = false;
        entries.forEach(entry => {
            if (entry.videoId === videoId && entry.title !== cleanTitle) {
                entry.title = cleanTitle;
                changed = true;
            }
        });

        if (changed) saveEntries(entries);
        return changed;
    }

    async function hydrateMissingTitles() {
        const entries = loadEntries();
        const missing = entries.filter(entry => entry?.videoId && (!entry.title || /^YouTube • /.test(entry.title)));
        if (!missing.length) return;

        for (const entry of missing) {
            const resolved = await fetchYouTubeTitle(entry) || getFallbackTitle(entry.videoId);
            const changed = updateEntryTitle(entry.videoId, resolved);
            if (changed && typeof window.renderYoutubeContent === 'function') {
                window.renderYoutubeContent({ skipHydration: true });
            }
        }
    }

    function loadEntries() {
        try {
            const parsed = window.PegasusSafeStorage.readJSON(YouTube_DATA_KEY, []);
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }

    function saveEntries(entries) {
        localStorage.setItem(YouTube_DATA_KEY, JSON.stringify(entries));
    }

    function triggerCloudPush() {
        if (!window.PegasusCloud) return;
        if (typeof window.PegasusCloud.push === 'function') window.PegasusCloud.push();
        else if (typeof window.PegasusCloud.upload === 'function') window.PegasusCloud.upload();
        else if (typeof window.PegasusCloud.sync === 'function') window.PegasusCloud.sync();
        else if (typeof window.PegasusCloud.save === 'function') window.PegasusCloud.save();
    }

    window.PegasusYouTube = {
        addLink: function() {
            const input = document.getElementById('youtubeLinkInput');
            if (!input) return;

            const normalized = normalizeYouTubeUrl(input.value);
            const errorBox = document.getElementById('youtubeError');

            if (!normalized) {
                if (errorBox) {
                    errorBox.textContent = 'Βάλε έγκυρο YouTube link.';
                    errorBox.style.display = 'block';
                }
                return;
            }

            const entries = loadEntries();
            const existingIndex = entries.findIndex(entry => entry.videoId === normalized.videoId);
            const newEntry = {
                id: `yt_${Date.now()}`,
                videoId: normalized.videoId,
                url: normalized.url,
                thumb: normalized.thumb,
                title: getFallbackTitle(normalized.videoId),
                dateAdded: new Date().toLocaleDateString('el-GR')
            };

            if (existingIndex !== -1) {
                entries.splice(existingIndex, 1);
            }

            entries.unshift(newEntry);
            saveEntries(entries);
            input.value = '';

            if (errorBox) {
                errorBox.textContent = '';
                errorBox.style.display = 'none';
            }

            window.renderYoutubeContent();
            hydrateMissingTitles();
            triggerCloudPush();
        },

        openVideo: function(id) {
            const entry = loadEntries().find(item => item.id === id);
            if (!entry?.url) return;
            window.open(entry.url, '_blank', 'noopener,noreferrer');
        },

        deleteLink: function(id) {
            if (!confirm('Διαγραφή αυτού του YouTube link;')) return;
            const nextEntries = loadEntries().filter(item => item.id !== id);
            saveEntries(nextEntries);
            window.renderYoutubeContent();
            triggerCloudPush();
        }
    };

    function injectStyles() {
        if (document.getElementById('pegasusYoutubeStyles')) return;
        const style = document.createElement('style');
        style.id = 'pegasusYoutubeStyles';
        style.textContent = `
            .pegasus-youtube-grid {
                width: 100%;
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 12px;
                padding-bottom: 90px;
            }

            .pegasus-youtube-card {
                position: relative;
                width: 100%;
                aspect-ratio: 16 / 9;
                overflow: hidden;
                border: 1px solid rgba(0, 255, 65, 0.35);
                border-radius: 16px;
                background: #050505;
                box-shadow: 0 0 18px rgba(0, 255, 65, 0.08);
                cursor: pointer;
            }

            .pegasus-youtube-card img {
                width: 100%;
                height: 100%;
                object-fit: cover;
                display: block;
                filter: saturate(1.05) contrast(1.03);
            }

            .pegasus-youtube-card::after {
                content: '▶';
                position: absolute;
                left: 50%;
                top: 50%;
                transform: translate(-50%, -50%);
                width: 46px;
                height: 46px;
                border-radius: 999px;
                display: flex;
                align-items: center;
                justify-content: center;
                background: rgba(0, 0, 0, 0.72);
                color: var(--main);
                border: 1px solid rgba(0, 255, 65, 0.55);
                font-size: 20px;
                line-height: 1;
                box-shadow: 0 0 18px rgba(0, 255, 65, 0.18);
                pointer-events: none;
            }

            .pegasus-youtube-delete {
                position: absolute;
                top: 7px;
                right: 7px;
                z-index: 3;
                width: 30px;
                height: 30px;
                border-radius: 999px;
                border: 1px solid rgba(255, 68, 68, 0.85);
                background: rgba(0, 0, 0, 0.78);
                color: #ff4444;
                font-weight: 900;
                font-size: 16px;
                line-height: 1;
                cursor: pointer;
            }

            .pegasus-youtube-title {
                position: absolute;
                left: 0;
                right: 0;
                bottom: 0;
                z-index: 2;
                min-height: 30px;
                padding: 7px 8px 6px;
                display: flex;
                align-items: flex-end;
                background: linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.86) 45%, rgba(0,0,0,0.94) 100%);
                color: #fff;
                font-size: 8.5px;
                font-weight: 900;
                line-height: 1.2;
                letter-spacing: 0.02em;
                text-shadow: 0 1px 3px rgba(0,0,0,0.95);
                pointer-events: none;
            }

            .pegasus-youtube-title span {
                display: -webkit-box;
                -webkit-line-clamp: 2;
                -webkit-box-orient: vertical;
                overflow: hidden;
            }
        `;
        document.head.appendChild(style);
    }

    function injectViewLayer() {
        if (document.getElementById('youtube')) return;
        injectStyles();

        const viewDiv = document.createElement('div');
        viewDiv.id = 'youtube';
        viewDiv.className = 'view';

        viewDiv.innerHTML = `
            <button class="btn-back" onclick="openView('home')">◀ Επιστροφή</button>

            <div class="section-title">YouTube</div>

            <div class="mini-card" style="border-color: var(--main); margin-bottom: 18px; padding: 15px;">
                <input type="url" id="youtubeLinkInput" placeholder="Βάλε YouTube link..." autocomplete="off" style="margin-bottom: 12px; border: 2px solid #333;">
                <button class="primary-btn" onclick="window.PegasusYouTube.addLink()">+ Προσθήκη video</button>
                <div id="youtubeError" style="display:none; margin-top:10px; color:#ff4444; font-size:11px; font-weight:900; text-align:center;"></div>
            </div>

            <div id="youtube-content" class="pegasus-youtube-grid"></div>
        `;

        document.body.appendChild(viewDiv);

        const input = viewDiv.querySelector('#youtubeLinkInput');
        if (input) {
            input.addEventListener('keydown', function(ev) {
                if (ev.key === 'Enter') {
                    ev.preventDefault();
                    window.PegasusYouTube.addLink();
                }
            });
        }
    }

    window.renderYoutubeContent = function(options = {}) {
        const container = document.getElementById('youtube-content');
        if (!container) return;

        const entries = loadEntries();

        if (!entries.length) {
            container.innerHTML = '<div class="mini-card" style="grid-column: 1 / -1; color:#555; font-size:11px; text-align:center; padding:20px;">Δεν έχεις αποθηκευμένα YouTube links.</div>';
            return;
        }

        container.innerHTML = entries.map(entry => {
            const title = compactTitle(entry.title || getFallbackTitle(entry.videoId));
            return `
                <div class="pegasus-youtube-card" role="button" tabindex="0" title="${escapeHTML(title)}" aria-label="Άνοιγμα YouTube video: ${escapeHTML(title)}" onclick="window.PegasusYouTube.openVideo(${escapeHTML(JSON.stringify(String(entry.id ?? '')))})" onkeydown="if(event.key==='Enter'){window.PegasusYouTube.openVideo(${escapeHTML(JSON.stringify(String(entry.id ?? '')))})}">
                    <button class="pegasus-youtube-delete" aria-label="Διαγραφή" onclick="event.stopPropagation(); window.PegasusYouTube.deleteLink(${escapeHTML(JSON.stringify(String(entry.id ?? '')))})">×</button>
                    <img src="${escapeHTML(entry.thumb)}" alt="${escapeHTML(title)}" loading="lazy">
                    <div class="pegasus-youtube-title"><span>${escapeHTML(title)}</span></div>
                </div>
            `;
        }).join('');

        if (!options.skipHydration) {
            hydrateMissingTitles();
        }
    };

    document.addEventListener('DOMContentLoaded', () => {
        injectViewLayer();
        window.renderYoutubeContent();

        if (window.registerPegasusModule) {
            window.registerPegasusModule({
                id: 'youtube',
                label: 'YouTube',
                icon: '▶️',
                sortOrder: 9999
            });
        }
    });
})();
