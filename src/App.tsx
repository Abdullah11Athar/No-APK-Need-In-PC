/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from "react";
import { Play, Search, AlertCircle, Loader2, Maximize, Volume2, Pause, SkipBack, SkipForward } from "lucide-react";
import Hls from "hls.js";
import { motion, AnimatePresence } from "motion/react";

export default function App() {
  const [url, setUrl] = useState("");
  const [streamUrl, setStreamUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isPlaying, setIsPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);

  const handlePlay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url) return;

    setLoading(true);
    setError("");
    setStreamUrl("");

    try {
      const response = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });

      const data = await response.json();

      if (response.ok) {
        setStreamUrl(data.streamUrl);
      } else {
        setError(data.error || "Failed to extract video stream.");
      }
    } catch (err) {
      setError("An error occurred while connecting to the server.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (streamUrl && videoRef.current) {
      const video = videoRef.current;

      // Use proxy for the stream to avoid CORS issues
      const proxiedUrl = `/api/proxy?url=${encodeURIComponent(streamUrl)}`;

      if (proxiedUrl.includes(".m3u8")) {
        if (Hls.isSupported()) {
          if (hlsRef.current) {
            hlsRef.current.destroy();
          }
          const hls = new Hls();
          hls.loadSource(proxiedUrl);
          hls.attachMedia(video);
          hlsRef.current = hls;
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            video.play();
            setIsPlaying(true);
          });
        } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = proxiedUrl;
          video.addEventListener("loadedmetadata", () => {
            video.play();
            setIsPlaying(true);
          });
        }
      } else {
        video.src = proxiedUrl;
        video.play();
        setIsPlaying(true);
      }
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
      }
    };
  }, [streamUrl]);

  const togglePlay = () => {
    if (videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
      } else {
        videoRef.current.play();
      }
      setIsPlaying(!isPlaying);
    }
  };

  return (
    <div className="min-h-screen bg-[#050505] text-white font-sans selection:bg-emerald-500/30">
      {/* Background Atmosphere */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-emerald-900/20 blur-[120px] rounded-full" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-900/20 blur-[120px] rounded-full" />
      </div>

      <main className="relative z-10 max-w-6xl mx-auto px-6 py-12 flex flex-col items-center">
        {/* Header Section */}
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center mb-12"
        >
          <h1 className="text-6xl md:text-8xl font-black tracking-tighter uppercase mb-4 bg-gradient-to-b from-white to-white/40 bg-clip-text text-transparent">
            MovieBox <span className="text-emerald-500">Web</span>
          </h1>
          <p className="text-white/50 text-lg max-w-xl mx-auto font-light tracking-wide">
            Paste your share link and play instantly in your browser. No APK required.
          </p>
        </motion.div>

        {/* Search Bar */}
        <motion.form 
          onSubmit={handlePlay}
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.1 }}
          className="w-full max-w-2xl relative group mb-16"
        >
          <div className="absolute -inset-1 bg-gradient-to-r from-emerald-500 to-blue-500 rounded-2xl blur opacity-20 group-hover:opacity-40 transition duration-500" />
          <div className="relative flex items-center bg-[#111] border border-white/10 rounded-2xl overflow-hidden backdrop-blur-xl">
            <div className="pl-6 text-white/40">
              <Search size={20} />
            </div>
            <input 
              type="text"
              placeholder="Paste MovieBox share URL (e.g., https://v.moviebox.ph/...)"
              className="w-full bg-transparent px-4 py-6 outline-none text-white placeholder:text-white/20 font-medium"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <button 
              type="submit"
              disabled={loading}
              className="bg-white text-black px-8 py-6 font-bold uppercase tracking-widest hover:bg-emerald-500 hover:text-white transition-all duration-300 disabled:opacity-50 flex items-center gap-2"
            >
              {loading ? <Loader2 className="animate-spin" size={20} /> : <Play size={20} />}
              Play
            </button>
          </div>
        </motion.form>

        {/* Video Player Section */}
        <AnimatePresence mode="wait">
          {error && (
            <motion.div 
              key="error"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex items-center gap-3 bg-red-500/10 border border-red-500/20 text-red-400 px-6 py-4 rounded-xl mb-8"
            >
              <AlertCircle size={20} />
              <p className="font-medium">{error}</p>
            </motion.div>
          )}

          {streamUrl && (
            <motion.div 
              key="player"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="w-full aspect-video bg-black rounded-3xl overflow-hidden shadow-2xl shadow-emerald-500/10 border border-white/5 relative group"
            >
              <video 
                ref={videoRef}
                className="w-full h-full object-contain"
                controls={false}
                onClick={togglePlay}
              />
              
              {/* Custom Controls Overlay (Simplified) */}
              <div className="absolute inset-x-0 bottom-0 p-8 bg-gradient-to-t from-black/80 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-6">
                    <button onClick={togglePlay} className="hover:text-emerald-500 transition-colors">
                      {isPlaying ? <Pause size={24} /> : <Play size={24} />}
                    </button>
                    <div className="flex items-center gap-4 text-white/40">
                      <SkipBack size={20} className="cursor-pointer hover:text-white" />
                      <SkipForward size={20} className="cursor-pointer hover:text-white" />
                    </div>
                  </div>
                  <div className="flex items-center gap-6">
                    <Volume2 size={24} className="text-white/60 hover:text-white cursor-pointer" />
                    <Maximize size={24} className="text-white/60 hover:text-white cursor-pointer" />
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Info Section */}
        {!streamUrl && !loading && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.5 }}
            className="grid grid-cols-1 md:grid-cols-3 gap-8 mt-24 w-full"
          >
            <div className="p-8 rounded-3xl bg-white/5 border border-white/5 backdrop-blur-sm">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 flex items-center justify-center text-emerald-500 mb-6">
                <Search size={24} />
              </div>
              <h3 className="text-xl font-bold mb-3">Extract</h3>
              <p className="text-white/40 font-light leading-relaxed">
                Our backend spoofs a mobile device to bypass restrictions and find the raw stream hidden in the share link.
              </p>
            </div>
            <div className="p-8 rounded-3xl bg-white/5 border border-white/5 backdrop-blur-sm">
              <div className="w-12 h-12 rounded-2xl bg-blue-500/20 flex items-center justify-center text-blue-500 mb-6">
                <AlertCircle size={24} />
              </div>
              <h3 className="text-xl font-bold mb-3">Proxy</h3>
              <p className="text-white/40 font-light leading-relaxed">
                Bypass CORS policies automatically. We stream the video through our proxy so it plays perfectly on your PC.
              </p>
            </div>
            <div className="p-8 rounded-3xl bg-white/5 border border-white/5 backdrop-blur-sm">
              <div className="w-12 h-12 rounded-2xl bg-purple-500/20 flex items-center justify-center text-purple-500 mb-6">
                <Play size={24} />
              </div>
              <h3 className="text-xl font-bold mb-3">HLS Support</h3>
              <p className="text-white/40 font-light leading-relaxed">
                Full support for .m3u8 HLS streams and standard MP4 files using industry-standard playback technology.
              </p>
            </div>
          </motion.div>
        )}
      </main>

      <footer className="relative z-10 py-12 text-center text-white/20 text-sm tracking-widest uppercase">
        MovieBox Web Player &copy; 2026 • Built for PC Browsers
      </footer>
    </div>
  );
}
