class VibesMusicPlayer {
    constructor() {
        this.player = null;
        this.currentVideoId = null;
        this.isPlaying = false;
        this.currentTime = 0;
        this.duration = 0;
        this.volume = 50;
        this.isLooping = false;
        this.loopStart = null;
        this.loopEnd = null;
        this.isDragging = false;
        this.isDraggingLoopMarker = false;
        this.draggingMarkerType = null;
        this.isLocalFile = false;
        this.currentLocalFile = null;
        this.audioTimeUpdateHandler = null;
        this.currentColors = ['#ff6b6b', '#4ecdc4', '#45b7d1'];
        this.recentTracks = JSON.parse(localStorage.getItem('recentTracks')) || [];
        
        this.initializeElements();
        this.bindEvents();
        this.loadRecentTracks();
        this.initializeYouTubeAPI();
        this.loadLocalMusic(); // Auto-load local music on startup
    }

    initializeElements() {
        this.urlInput = document.getElementById('urlInput');
        this.loadBtn = document.getElementById('loadBtn');
        this.playBtn = document.getElementById('playBtn');
        this.loopBtn = document.getElementById('loopBtn');
        this.volumeBtn = document.getElementById('volumeBtn');
        this.volumeSlider = document.getElementById('volumeSlider');
        this.progressBar = document.getElementById('progressBar');
        this.progressFill = document.getElementById('progressFill');
        this.progressHandle = document.getElementById('progressHandle');
        this.currentTimeEl = document.getElementById('currentTime');
        this.totalTimeEl = document.getElementById('totalTime');
        this.trackTitle = document.getElementById('trackTitle');
        this.trackArtist = document.getElementById('trackArtist');
        this.videoOverlay = document.getElementById('videoOverlay');
        this.recentList = document.getElementById('recentList');
        this.startMarker = document.getElementById('startMarker');
        this.endMarker = document.getElementById('endMarker');
        this.sidebar = document.getElementById('sidebar');
        this.sidebarToggle = document.getElementById('sidebarToggle');
        this.sidebarCollapsedToggle = document.getElementById('sidebarCollapsedToggle');
        this.localMusicList = document.getElementById('localMusicList');
    }

    bindEvents() {
        this.loadBtn.addEventListener('click', () => this.loadVideo());
        this.urlInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.loadVideo();
        });
        
        this.playBtn.addEventListener('click', () => this.togglePlay());
        this.loopBtn.addEventListener('click', () => this.toggleLoop());
        this.volumeSlider.addEventListener('input', (e) => this.setVolume(e.target.value));
        
        this.progressBar.addEventListener('click', (e) => this.seekTo(e));
        this.progressBar.addEventListener('mousedown', (e) => this.startDragging(e));
        
        // Loop marker dragging
        this.startMarker.addEventListener('mousedown', (e) => this.startMarkerDrag(e));
        this.endMarker.addEventListener('mousedown', (e) => this.startMarkerDrag(e));
        
        // Sidebar controls
        this.sidebarToggle.addEventListener('click', () => this.toggleSidebar());
        this.sidebarCollapsedToggle.addEventListener('click', () => this.toggleSidebar());
        
        document.addEventListener('mousemove', (e) => this.onMouseMove(e));
        document.addEventListener('mouseup', () => this.stopDragging());
        
        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => this.handleKeyboard(e));
    }

    initializeYouTubeAPI() {
        window.onYouTubeIframeAPIReady = () => {
            this.player = new YT.Player('videoPlayer', {
                height: '100%',
                width: '100%',
                videoId: '',
                playerVars: {
                    'playsinline': 1,
                    'controls': 0,
                    'showinfo': 0,
                    'rel': 0,
                    'iv_load_policy': 3,
                    'modestbranding': 1,
                    'fs': 0,
                    'disablekb': 1,
                    'enablejsapi': 1,
                    'origin': window.location.origin,
                    'end': 9999999
                },
                events: {
                    'onReady': () => this.onPlayerReady(),
                    'onStateChange': (event) => this.onPlayerStateChange(event),
                    'onError': (event) => this.onPlayerError(event)
                }
            });
        };
    }

    onPlayerReady() {
        this.setVolume(this.volume);
        this.startProgressUpdate();
        this.hideYouTubeOverlays();
    }

    hideYouTubeOverlays() {
        // Hide YouTube's "More videos" overlay
        const style = document.createElement('style');
        style.textContent = `
            .ytp-pause-overlay,
            .ytp-scroll-min,
            .ytp-player-content,
            .ytp-endscreen-content,
            .ytp-ce-element,
            .ytp-cards-teaser,
            .ytp-endscreen-previous,
            .ytp-endscreen-next,
            .ytp-show-cards-title,
            .ytp-videowall-still,
            .ytp-endscreen-element {
                display: none !important;
                visibility: hidden !important;
                opacity: 0 !important;
            }
            
            #videoPlayer iframe {
                pointer-events: none;
            }
        `;
        document.head.appendChild(style);
        
        // Also try to hide overlays via iframe access
        setTimeout(() => {
            try {
                const iframe = document.querySelector('#videoPlayer iframe');
                if (iframe && iframe.contentDocument) {
                    const iframeStyle = iframe.contentDocument.createElement('style');
                    iframeStyle.textContent = `
                        .ytp-pause-overlay,
                        .ytp-endscreen-content,
                        .ytp-ce-element,
                        .ytp-cards-teaser {
                            display: none !important;
                        }
                    `;
                    iframe.contentDocument.head.appendChild(iframeStyle);
                }
            } catch (e) {
                // Cross-origin restrictions, ignore
            }
        }, 1000);
    }

    onPlayerStateChange(event) {
        if (event.data === YT.PlayerState.PLAYING) {
            this.isPlaying = true;
            this.playBtn.innerHTML = '<i class="fas fa-pause"></i>';
            this.videoOverlay.classList.add('hidden');
            this.hideYouTubeOverlays();
        } else {
            this.isPlaying = false;
            this.playBtn.innerHTML = '<i class="fas fa-play"></i>';
            if (event.data === YT.PlayerState.PAUSED) {
                this.showAnimatedOverlay();
                this.hideYouTubeOverlays();
            }
        }

        if (event.data === YT.PlayerState.ENDED) {
            if (this.isLooping) {
                this.player.seekTo(this.loopStart || 0);
                this.player.playVideo();
            } else {
                this.showAnimatedOverlay();
            }
        }

        // Handle video unavailable/unplayable
        if (event.data === YT.PlayerState.UNSTARTED) {
            // Check if video failed to load after a delay
            setTimeout(() => {
                if (this.player.getPlayerState() === YT.PlayerState.UNSTARTED && this.currentVideoId) {
                    this.handleVideoError();
                }
            }, 3000);
        }
    }

    showAnimatedOverlay() {
        this.videoOverlay.classList.remove('hidden');
        this.updateAnimatedBackground();
        this.hideYouTubeOverlays();
    }

    generateColorsFromVideo(title, author) {
        // Generate colors based on video content
        const text = (title + author).toLowerCase();
        const colors = [];
        
        // Hash the text to generate consistent colors
        let hash = 0;
        for (let i = 0; i < text.length; i++) {
            hash = text.charCodeAt(i) + ((hash << 5) - hash);
        }
        
        // Generate 3 harmonious colors
        for (let i = 0; i < 3; i++) {
            const hue = (Math.abs(hash + i * 120) % 360);
            const saturation = 60 + (Math.abs(hash + i * 50) % 30);
            const lightness = 45 + (Math.abs(hash + i * 30) % 20);
            colors.push(`hsl(${hue}, ${saturation}%, ${lightness}%)`);
        }
        
        this.currentColors = colors;
    }

    updateAnimatedBackground() {
        const overlay = this.videoOverlay;
        const [color1, color2, color3] = this.currentColors;
        
        overlay.style.background = `
            linear-gradient(45deg, ${color1}, ${color2}, ${color3}),
            linear-gradient(-45deg, ${color2}, ${color3}, ${color1})
        `;
        overlay.style.backgroundSize = '400% 400%';
        overlay.style.animation = 'gradientShift 8s ease infinite';
    }

    onPlayerError(event) {
        console.error('YouTube Player Error:', event.data);
        this.handleVideoError();
    }

    handleVideoError() {
        this.videoOverlay.classList.remove('hidden');
        this.trackTitle.textContent = 'Video Unavailable';
        this.trackArtist.textContent = 'This video cannot be embedded. Try opening it directly on YouTube.';
        
        // Create a button to open in YouTube
        if (!document.getElementById('openYouTubeBtn')) {
            const openBtn = document.createElement('button');
            openBtn.id = 'openYouTubeBtn';
            openBtn.className = 'open-youtube-btn';
            openBtn.innerHTML = '<i class="fab fa-youtube"></i> Open on YouTube';
            openBtn.onclick = () => {
                if (this.currentVideoId) {
                    window.electronAPI.openExternal(`https://www.youtube.com/watch?v=${this.currentVideoId}`);
                }
            };
            
            document.querySelector('.track-info').appendChild(openBtn);
        }
        
        this.loadBtn.classList.remove('loading');
    }

    extractVideoId(url) {
        const regex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/;
        const match = url.match(regex);
        return match ? match[1] : null;
    }

    async loadVideo() {
        const url = this.urlInput.value.trim();
        if (!url) return;

        // Stop any local audio and reset local file mode
        this.stopAllAudio();
        this.resetLocalAudioState();
        this.isLocalFile = false;
        this.currentLocalFile = null;
        document.getElementById('videoPlayer').style.display = 'block';
        
        const videoId = this.extractVideoId(url);
        if (!videoId) {
            alert('Please enter a valid YouTube URL');
            return;
        }

        this.loadBtn.classList.add('loading');
        
        // Clear any existing error button
        const existingBtn = document.getElementById('openYouTubeBtn');
        if (existingBtn) {
            existingBtn.remove();
        }
        
        try {
            // Get video info
            const videoInfo = await this.getVideoInfo(videoId);
            
            if (this.player) {
                this.player.loadVideoById(videoId);
                this.currentVideoId = videoId;
                this.duration = 0;
                
                this.trackTitle.textContent = videoInfo.title;
                this.trackArtist.textContent = videoInfo.author;
                
                // Generate colors based on video title/author
                this.generateColorsFromVideo(videoInfo.title, videoInfo.author);
                
                // Apply gradients to entire app
                this.updateAppGradient();
                
                // Add to recent tracks
                this.addToRecentTracks({
                    videoId,
                    title: videoInfo.title,
                    author: videoInfo.author,
                    url
                });
                
                this.urlInput.value = '';
            }
        } catch (error) {
            console.error('Error loading video:', error);
            alert('Error loading video. Please try again.');
        } finally {
            this.loadBtn.classList.remove('loading');
        }
    }

    async getVideoInfo(videoId) {
        // Since we can't use ytdl-core in the renderer process, we'll use YouTube's oEmbed API
        try {
            const response = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`);
            const data = await response.json();
            return {
                title: data.title,
                author: data.author_name
            };
        } catch (error) {
            return {
                title: 'Unknown Title',
                author: 'Unknown Artist'
            };
        }
    }

    togglePlay() {
        if (this.isLocalFile) {
            const audioPlayer = document.getElementById('audioPlayer');
            if (audioPlayer.paused) {
                // Stop any YouTube video before playing local
                if (this.player && this.player.pauseVideo) {
                    this.player.pauseVideo();
                }
                
                audioPlayer.play();
                this.playBtn.innerHTML = '<i class="fas fa-pause"></i>';
                this.isPlaying = true;
            } else {
                audioPlayer.pause();
                this.playBtn.innerHTML = '<i class="fas fa-play"></i>';
                this.isPlaying = false;
            }
        } else if (this.player && this.currentVideoId) {
            // Stop any local audio before playing YouTube
            const audioPlayer = document.getElementById('audioPlayer');
            if (audioPlayer && !audioPlayer.paused) {
                audioPlayer.pause();
            }
            
            if (this.isPlaying) {
                this.player.pauseVideo();
            } else {
                this.player.playVideo();
            }
        }
    }

    toggleLoop() {
        this.isLooping = !this.isLooping;
        this.loopBtn.classList.toggle('active', this.isLooping);
        
        if (!this.isLooping) {
            this.clearLoop();
        }
    }

    setVolume(volume) {
        this.volume = volume;
        
        // Apply volume to YouTube player
        if (this.player && this.player.setVolume) {
            this.player.setVolume(volume);
        }
        
        // Apply volume to local audio player
        const audioPlayer = document.getElementById('audioPlayer');
        if (audioPlayer) {
            audioPlayer.volume = volume / 100;
        }
        
        // Update volume icon
        const icon = this.volumeBtn.querySelector('i');
        if (volume == 0) {
            icon.className = 'fas fa-volume-mute';
        } else if (volume < 50) {
            icon.className = 'fas fa-volume-down';
        } else {
            icon.className = 'fas fa-volume-up';
        }
    }

    startProgressUpdate() {
        setInterval(() => {
            if (this.player && this.isPlaying) {
                this.currentTime = this.player.getCurrentTime();
                this.duration = this.player.getDuration();
                
                this.updateProgressBar();
                this.updateTimeDisplays();
                this.checkLoopBounds();
            }
        }, 100);
    }

    updateProgressBar() {
        if (this.duration > 0) {
            const percentage = (this.currentTime / this.duration) * 100;
            this.progressFill.style.width = percentage + '%';
            this.progressHandle.style.left = percentage + '%';
        }
    }

    updateTimeDisplays() {
        this.currentTimeEl.textContent = this.formatTime(this.currentTime);
        this.totalTimeEl.textContent = this.formatTime(this.duration);
    }

    formatTime(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    }

    updateCurrentTimeDisplay(time) {
        this.currentTimeEl.textContent = this.formatTime(time);
    }

    updateTotalTimeDisplay(time) {
        this.duration = time;
        this.totalTimeEl.textContent = this.formatTime(time);
    }

    seekTo(event) {
        if (this.duration === 0) return;
        
        const rect = this.progressBar.getBoundingClientRect();
        const percentage = (event.clientX - rect.left) / rect.width;
        const seekTime = percentage * this.duration;
        
        if (this.isLocalFile) {
            const audioPlayer = document.getElementById('audioPlayer');
            audioPlayer.currentTime = seekTime;
        } else if (this.player) {
            this.player.seekTo(seekTime);
        }
        
        this.currentTime = seekTime;
    }

    startDragging(event) {
        this.isDragging = true;
        this.seekTo(event);
    }

    onMouseMove(event) {
        if (this.isDragging) {
            this.seekTo(event);
        } else if (this.isDraggingLoopMarker) {
            this.updateLoopMarkerPosition(event);
        }
    }

    stopDragging() {
        this.isDragging = false;
        this.isDraggingLoopMarker = false;
        this.draggingMarkerType = null;
    }

    startMarkerDrag(event) {
        event.stopPropagation();
        this.isDraggingLoopMarker = true;
        this.draggingMarkerType = event.target.id === 'startMarker' ? 'start' : 'end';
    }

    updateLoopMarkerPosition(event) {
        if (!this.isDraggingLoopMarker || this.duration === 0) return;
        
        const rect = this.progressBar.getBoundingClientRect();
        const percentage = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
        const time = percentage * this.duration;
        
        if (this.draggingMarkerType === 'start') {
            this.loopStart = time;
            this.startMarker.style.left = percentage * 100 + '%';
            this.startMarker.classList.add('active');
        } else if (this.draggingMarkerType === 'end') {
            this.loopEnd = time;
            this.endMarker.style.left = percentage * 100 + '%';
            this.endMarker.classList.add('active');
        }
    }

    setLoopStart() {
        if (!this.player) return;
        
        this.loopStart = this.currentTime;
        const percentage = (this.loopStart / this.duration) * 100;
        this.startMarker.style.left = percentage + '%';
        this.startMarker.classList.add('active');
    }

    setLoopEnd() {
        if (!this.player) return;
        
        this.loopEnd = this.currentTime;
        const percentage = (this.loopEnd / this.duration) * 100;
        this.endMarker.style.left = percentage + '%';
        this.endMarker.classList.add('active');
    }

    clearLoop() {
        this.loopStart = null;
        this.loopEnd = null;
        this.startMarker.classList.remove('active');
        this.endMarker.classList.remove('active');
    }

    checkLoopBounds() {
        if (this.isLooping && this.loopStart !== null && this.loopEnd !== null) {
            if (this.currentTime >= this.loopEnd) {
                this.player.seekTo(this.loopStart);
            }
        }
    }

    addToRecentTracks(track) {
        // Remove if already exists
        this.recentTracks = this.recentTracks.filter(t => t.videoId !== track.videoId);
        
        // Add to beginning
        this.recentTracks.unshift(track);
        
        // Keep only last 10
        this.recentTracks = this.recentTracks.slice(0, 10);
        
        // Save to localStorage
        localStorage.setItem('recentTracks', JSON.stringify(this.recentTracks));
        
        this.loadRecentTracks();
    }

    loadRecentTracks() {
        this.recentList.innerHTML = '';
        
        this.recentTracks.forEach(track => {
            const item = document.createElement('div');
            item.className = 'recent-item';
            item.innerHTML = `
                <div class="recent-item-title">${track.title}</div>
                <div class="recent-item-channel">${track.author}</div>
            `;
            
            item.addEventListener('click', () => {
                // Ensure we have a valid URL
                if (track.url && track.url.trim()) {
                    this.urlInput.value = track.url;
                    this.loadVideo();
                } else if (track.videoId) {
                    // Fallback to constructing URL from videoId
                    this.urlInput.value = `https://www.youtube.com/watch?v=${track.videoId}`;
                    this.loadVideo();
                } else {
                    console.error('No valid URL or videoId found for track:', track);
                }
            });
            
            this.recentList.appendChild(item);
        });
    }

    toggleSidebar() {
        this.sidebar.classList.toggle('collapsed');
        this.sidebarCollapsedToggle.classList.toggle('visible');
    }

    async loadLocalMusic() {
        try {
            // Auto-load local music files without button click
            const musicFiles = await window.electronAPI.browseLocalMusic();
            this.displayLocalMusic(musicFiles);
        } catch (error) {
            console.error('Error loading local music:', error);
            // Silently fail - don't show error for auto-loading
        }
    }

    formatFileName(fileName) {
        // Remove common patterns and clean up the name
        let cleaned = fileName
            .replace(/\.(mp3|wav|flac|m4a|aac|ogg|wma)$/i, '') // Remove extension
            .replace(/[-_]/g, ' ') // Replace hyphens and underscores with spaces
            .replace(/\s+/g, ' ') // Replace multiple spaces with single space
            .trim();
        
        // Capitalize first letter of each word
        return cleaned.split(' ')
            .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
            .join(' ');
    }

    displayLocalMusic(files) {
        this.localMusicList.innerHTML = '';
        
        if (!files || files.length === 0) {
            const emptyMsg = document.createElement('div');
            emptyMsg.className = 'local-music-empty';
            emptyMsg.textContent = 'No music files found';
            emptyMsg.style.color = '#a0a0a0';
            emptyMsg.style.fontSize = '12px';
            emptyMsg.style.textAlign = 'center';
            emptyMsg.style.padding = '20px';
            this.localMusicList.appendChild(emptyMsg);
            return;
        }
        
        files.forEach(file => {
            const item = document.createElement('div');
            item.className = 'local-music-item';
            
            const formattedName = this.formatFileName(file.name);
            item.innerHTML = `
                <div class="local-music-item-name">${formattedName}</div>
                <div class="local-music-item-format">${file.extension.toUpperCase().replace('.', '')}</div>
            `;
            
            item.addEventListener('click', () => {
                this.playLocalFile(file);
            });
            
            this.localMusicList.appendChild(item);
        });
    }

    playLocalFile(file) {
        try {
            // Stop all other audio sources
            this.stopAllAudio();
            
            // Hide YouTube player and show audio overlay
            if (this.player) {
                this.player.pauseVideo();
            }
            document.getElementById('videoPlayer').style.display = 'none';
            
            // Get audio player and set up for local file
            const audioPlayer = document.getElementById('audioPlayer');
            
            // Use proper file URL format for Electron
            const fileUrl = `file://${file.path.replace(/\\/g, '/')}`;
            audioPlayer.src = fileUrl;
            
            // Update track info with formatted name
            const formattedName = this.formatFileName(file.name);
            document.getElementById('trackTitle').textContent = formattedName;
            document.getElementById('trackArtist').textContent = `Local Music • ${file.extension.toUpperCase().replace('.', '')}`;
            
            // Generate colors for local file based on filename
            this.generateColorsFromLocalFile(formattedName);
            
            // Apply gradients to entire app
            this.updateAppGradient();
            
            // Show animated overlay with gradient
            this.showAnimatedOverlay();
            
            // Set up audio player event listeners
            audioPlayer.addEventListener('loadedmetadata', () => {
                this.isLocalFile = true;
                this.currentLocalFile = file;
                this.setupLocalAudioControls();
            });
            
            audioPlayer.addEventListener('error', (e) => {
                console.error('Error loading local file:', e);
                console.error('File path:', file.path);
                console.error('File URL:', fileUrl);
                alert(`Error playing local file: ${file.name}. Make sure the file exists and is a supported audio format.`);
            });
            
            // Load the audio
            audioPlayer.load();
            
        } catch (error) {
            console.error('Error playing local file:', error);
            alert('Error playing local file.');
        }
    }

    generateColorsFromLocalFile(fileName) {
        // Generate colors based on local file name
        const text = fileName.toLowerCase();
        const colors = [];
        
        // Hash the text to generate consistent colors
        let hash = 0;
        for (let i = 0; i < text.length; i++) {
            hash = text.charCodeAt(i) + ((hash << 5) - hash);
        }
        
        // Generate 3 harmonious colors with warmer tones for local music
        for (let i = 0; i < 3; i++) {
            const hue = (Math.abs(hash + i * 137) % 360); // Use golden angle for better distribution
            const saturation = 65 + (Math.abs(hash + i * 50) % 25); // Higher saturation
            const lightness = 50 + (Math.abs(hash + i * 30) % 15); // Balanced lightness
            colors.push(`hsl(${hue}, ${saturation}%, ${lightness}%)`);
        }
        
        this.currentColors = colors;
    }

    resetLocalAudioState() {
        const audioPlayer = document.getElementById('audioPlayer');
        if (audioPlayer) {
            // Remove all event listeners to prevent conflicts
            if (this.audioTimeUpdateHandler) {
                audioPlayer.removeEventListener('timeupdate', this.audioTimeUpdateHandler);
                this.audioTimeUpdateHandler = null;
            }
            
            // Clear any other audio event listeners
            const newAudioPlayer = audioPlayer.cloneNode(true);
            audioPlayer.parentNode.replaceChild(newAudioPlayer, audioPlayer);
        }
        
        // Reset play button to prevent conflicts
        const newPlayBtn = this.playBtn.cloneNode(true);
        this.playBtn.parentNode.replaceChild(newPlayBtn, this.playBtn);
        this.playBtn = newPlayBtn;
        
        // Re-bind play button event for YouTube
        this.playBtn.addEventListener('click', () => this.togglePlay());
    }

    stopAllAudio() {
        // Stop YouTube player
        if (this.player && this.player.pauseVideo) {
            try {
                this.player.pauseVideo();
            } catch (e) {
                console.log('YouTube player not ready');
            }
        }
        
        // Stop local audio
        const audioPlayer = document.getElementById('audioPlayer');
        if (audioPlayer) {
            audioPlayer.pause();
            audioPlayer.currentTime = 0;
            // Clear the src to fully stop the audio
            audioPlayer.src = '';
        }
        
        // Stop visualizer
        this.stopVisualizer();
        
        // Reset play button and state
        this.playBtn.innerHTML = '<i class="fas fa-play"></i>';
        this.isPlaying = false;
        
        // Clear any audio event listeners
        if (this.audioTimeUpdateHandler) {
            audioPlayer.removeEventListener('timeupdate', this.audioTimeUpdateHandler);
        }
    }

    updateAppGradient() {
        const [color1, color2, color3] = this.currentColors;
        
        // Update CSS custom properties for app-wide gradient
        document.documentElement.style.setProperty('--gradient-color-1', color1);
        document.documentElement.style.setProperty('--gradient-color-2', color2);
        document.documentElement.style.setProperty('--gradient-color-3', color3);
        
        // Apply gradient to title bar
        const titleBar = document.querySelector('.title-bar');
        if (titleBar) {
            titleBar.style.background = `linear-gradient(135deg, ${color1}22, ${color2}22, ${color3}22)`;
            titleBar.style.backdropFilter = 'blur(20px)';
        }
        
        // Apply gradient to sidebar
        const sidebar = document.querySelector('.sidebar');
        if (sidebar) {
            sidebar.style.background = `linear-gradient(135deg, ${color1}15, ${color2}15, ${color3}15)`;
            sidebar.style.backdropFilter = 'blur(20px)';
            sidebar.style.borderRight = `1px solid ${color2}40`;
        }
        
        // Apply gradient to main container
        const mainContainer = document.querySelector('.main-container');
        if (mainContainer) {
            mainContainer.style.background = `linear-gradient(135deg, ${color1}08, ${color2}08, ${color3}08)`;
        }
        
        // Apply gradient to controls
        const controlsContainer = document.querySelector('.controls-container');
        if (controlsContainer) {
            controlsContainer.style.background = `linear-gradient(135deg, ${color1}20, ${color2}20, ${color3}20)`;
            controlsContainer.style.backdropFilter = 'blur(20px)';
        }
    }

    setupLocalAudioControls() {
        if (!this.currentLocalFile) return;
        
        this.updatePlayButton(false);
        this.localAudioPlaying = false;
    }

    updateProgressFromAudio() {
        const audioPlayer = document.getElementById('audioPlayer');
        const currentTime = audioPlayer.currentTime;
        const duration = audioPlayer.duration;
        
        if (duration > 0) {
            const progress = (currentTime / duration) * 100;
            document.getElementById('progressFill').style.width = progress + '%';
            document.getElementById('progressHandle').style.left = progress + '%';
            this.updateCurrentTimeDisplay(currentTime);
        }
    }

    initializeAudioVisualizer() {
        if (!this.canvas || !this.canvasCtx) {
            console.warn('Canvas not found or context not available');
            return;
        }
        
        // Set canvas size to match container
        this.resizeCanvas();
        window.addEventListener('resize', () => this.resizeCanvas());
        
        // Draw initial test to verify canvas is working
        this.drawInitialTest();
        
        // Initialize Web Audio API
        try {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            this.analyser = this.audioContext.createAnalyser();
            this.analyser.fftSize = 256;
            this.dataArray = new Uint8Array(this.analyser.frequencyBinCount);
            console.log('Web Audio API initialized successfully');
        } catch (error) {
            console.warn('Web Audio API not supported:', error);
        }
    }

    drawInitialTest() {
        if (!this.canvasCtx || !this.canvas) return;
        
        const width = this.canvas.width / (window.devicePixelRatio || 1);
        const height = this.canvas.height / (window.devicePixelRatio || 1);
        
        // Clear canvas
        this.canvasCtx.clearRect(0, 0, width, height);
        
        // Draw a simple gradient to test canvas
        const gradient = this.canvasCtx.createLinearGradient(0, 0, width, height);
        gradient.addColorStop(0, '#ff6b6b20');
        gradient.addColorStop(0.5, '#4ecdc430');
        gradient.addColorStop(1, '#45b7d120');
        
        this.canvasCtx.fillStyle = gradient;
        this.canvasCtx.fillRect(0, 0, width, height);
        
        // Add some static bars
        for (let i = 0; i < 20; i++) {
            const x = (i / 20) * width;
            const barHeight = 20 + (i % 3) * 10;
            
            this.canvasCtx.fillStyle = '#4ecdc440';
            this.canvasCtx.fillRect(x, height - barHeight, width / 25, barHeight);
        }
        
        console.log('Initial test pattern drawn');
    }

    resizeCanvas() {
        if (!this.canvas) return;
        
        const container = this.canvas.parentElement;
        const rect = container.getBoundingClientRect();
        
        // Set canvas size
        this.canvas.width = rect.width;
        this.canvas.height = rect.height;
        
        // Scale for high DPI displays
        const dpr = window.devicePixelRatio || 1;
        this.canvas.width = rect.width * dpr;
        this.canvas.height = rect.height * dpr;
        this.canvas.style.width = rect.width + 'px';
        this.canvas.style.height = rect.height + 'px';
        
        if (this.canvasCtx) {
            this.canvasCtx.scale(dpr, dpr);
        }
    }

    setupVisualizerForLocalAudio(audioElement) {
        // Store reference for later connection
        this.pendingAudioElement = audioElement;
        
        // The visualizer will be connected when user clicks play
        // due to Web Audio API requiring user interaction
    }

    connectAudioToVisualizer(audioElement) {
        if (!this.audioContext || !this.analyser || !audioElement) {
            console.warn('Audio context not ready or missing audio element');
            return;
        }
        
        try {
            // Don't create new source if already connected
            if (this.audioSource) {
                console.log('Audio source already connected');
                return;
            }
            
            // Create media element source
            this.audioSource = this.audioContext.createMediaElementSource(audioElement);
            
            // Connect source to analyser and destination
            this.audioSource.connect(this.analyser);
            this.analyser.connect(this.audioContext.destination);
            
            console.log('Audio connected to visualizer successfully');
            
        } catch (error) {
            console.warn('Error connecting audio to visualizer:', error);
            
            // If source creation failed, it might already be connected
            if (error.name === 'InvalidStateError') {
                console.log('Audio element already has a source, continuing...');
            }
        }
    }

    startVisualizer() {
        if (this.visualizerAnimationId) return; // Already running
        
        console.log('Starting visualizer...');
        
        const animate = () => {
            if (!this.isPlaying) {
                this.visualizerAnimationId = null;
                console.log('Stopping visualizer - not playing');
                return;
            }
            
            if (this.analyser && this.dataArray) {
                this.analyser.getByteFrequencyData(this.dataArray);
                this.drawVisualizer();
            } else {
                // Draw a simple test pattern if no audio data
                this.drawTestPattern();
            }
            
            this.visualizerAnimationId = requestAnimationFrame(animate);
        };
        
        animate();
    }

    drawTestPattern() {
        if (!this.canvasCtx || !this.canvas) return;
        
        const width = this.canvas.width / (window.devicePixelRatio || 1);
        const height = this.canvas.height / (window.devicePixelRatio || 1);
        
        // Clear canvas
        this.canvasCtx.clearRect(0, 0, width, height);
        
        // Get current colors
        const [color1, color2, color3] = this.currentColors;
        
        // Draw animated test bars
        const time = Date.now() * 0.001;
        const barCount = 64;
        const barWidth = width / barCount;
        
        for (let i = 0; i < barCount; i++) {
            const barHeight = (Math.sin(time * 2 + i * 0.1) * 0.5 + 0.5) * height * 0.4;
            
            const gradient = this.canvasCtx.createLinearGradient(0, height - barHeight, 0, height);
            gradient.addColorStop(0, color1 + '80');
            gradient.addColorStop(0.5, color2 + '60');
            gradient.addColorStop(1, color3 + '40');
            
            this.canvasCtx.fillStyle = gradient;
            this.canvasCtx.fillRect(i * barWidth, height - barHeight, barWidth - 1, barHeight);
        }
    }

    stopVisualizer() {
        if (this.visualizerAnimationId) {
            cancelAnimationFrame(this.visualizerAnimationId);
            this.visualizerAnimationId = null;
        }
        
        // Clear canvas
        if (this.canvasCtx && this.canvas) {
            this.canvasCtx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        }
    }

    drawVisualizer() {
        if (!this.canvasCtx || !this.canvas || !this.dataArray) {
            console.warn('Canvas or data not ready for visualization');
            return;
        }
        
        const width = this.canvas.width / (window.devicePixelRatio || 1);
        const height = this.canvas.height / (window.devicePixelRatio || 1);
        
        // Clear canvas
        this.canvasCtx.clearRect(0, 0, width, height);
        
        // Get current colors
        const [color1, color2, color3] = this.currentColors;
        
        // Create gradient background
        const gradient = this.canvasCtx.createLinearGradient(0, 0, width, height);
        gradient.addColorStop(0, color1 + '20');
        gradient.addColorStop(0.5, color2 + '30');
        gradient.addColorStop(1, color3 + '20');
        
        // Fill background with subtle gradient
        this.canvasCtx.fillStyle = gradient;
        this.canvasCtx.fillRect(0, 0, width, height);
        
        // Draw frequency bars
        const barWidth = width / this.dataArray.length * 2;
        let x = 0;
        
        for (let i = 0; i < this.dataArray.length; i++) {
            const barHeight = (this.dataArray[i] / 255) * height * 0.4;
            
            // Create individual bar gradient
            const barGradient = this.canvasCtx.createLinearGradient(0, height - barHeight, 0, height);
            barGradient.addColorStop(0, color1 + '80');
            barGradient.addColorStop(0.5, color2 + '60');
            barGradient.addColorStop(1, color3 + '40');
            
            this.canvasCtx.fillStyle = barGradient;
            this.canvasCtx.fillRect(x, height - barHeight, barWidth - 1, barHeight);
            
            x += barWidth;
        }
        
        // Add floating particles effect
        this.drawParticles();
    }

    drawParticles() {
        if (!this.canvasCtx || !this.dataArray) return;
        
        const width = this.canvas.width / (window.devicePixelRatio || 1);
        const height = this.canvas.height / (window.devicePixelRatio || 1);
        const [color1, color2, color3] = this.currentColors;
        
        // Calculate average frequency for particle intensity
        const average = this.dataArray.reduce((sum, value) => sum + value, 0) / this.dataArray.length;
        const intensity = average / 255;
        
        // Draw floating particles
        const particleCount = Math.floor(intensity * 20);
        
        for (let i = 0; i < particleCount; i++) {
            const x = Math.random() * width;
            const y = Math.random() * height;
            const size = Math.random() * 3 + 1;
            const alpha = Math.random() * 0.5 + 0.2;
            
            const colorIndex = Math.floor(Math.random() * 3);
            const color = [color1, color2, color3][colorIndex];
            
            this.canvasCtx.fillStyle = color + Math.floor(alpha * 255).toString(16).padStart(2, '0');
            this.canvasCtx.beginPath();
            this.canvasCtx.arc(x, y, size, 0, Math.PI * 2);
            this.canvasCtx.fill();
        }
    }

    handleKeyboard(event) {
        if (event.target.tagName === 'INPUT') return;
        
        switch (event.code) {
            case 'Space':
                event.preventDefault();
                this.togglePlay();
                break;
            case 'KeyL':
                this.toggleLoop();
                break;
            case 'KeyS':
                if (this.isLooping && this.player) {
                    this.setLoopStart();
                }
                break;
            case 'KeyE':
                if (this.isLooping && this.player) {
                    this.setLoopEnd();
                }
                break;
            case 'KeyC':
                if (this.isLooping) {
                    this.clearLoop();
                }
                break;
            case 'ArrowLeft':
                if (this.isLocalFile) {
                    const audioPlayer = document.getElementById('audioPlayer');
                    audioPlayer.currentTime = Math.max(0, audioPlayer.currentTime - 10);
                } else if (this.player) {
                    this.player.seekTo(Math.max(0, this.currentTime - 10));
                }
                break;
            case 'ArrowRight':
                if (this.isLocalFile) {
                    const audioPlayer = document.getElementById('audioPlayer');
                    audioPlayer.currentTime = Math.min(audioPlayer.duration, audioPlayer.currentTime + 10);
                } else if (this.player) {
                    this.player.seekTo(Math.min(this.duration, this.currentTime + 10));
                }
                break;
            case 'KeyM':
                const currentVolume = this.volumeSlider.value;
                this.setVolume(currentVolume == 0 ? 50 : 0);
                this.volumeSlider.value = this.volume;
                break;
        }
    }
}

// Initialize the app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    new VibesMusicPlayer();
});
