
// Add missing React and hook imports
import React, { useState, useEffect, useRef } from 'react';
import { searchVietnamPlaces, MapDiscoveryResult, getTransportAdvice, getDestinationInsights } from '../services/geminiService';
import { VIETNAM_PLACES } from '../constants';
import { Place, Attraction, Language } from '../types';
import { translations } from '../locales';

declare var L: any;

// Helper to calculate distance in KM
const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const R = 6371; 
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2); 
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
  return R * c;
};

interface MapProps {
  lang?: Language;
  focusId?: string; // placeId or attractionId to autofocus
}

const VietnamMap: React.FC<MapProps> = ({ lang = 'vi', focusId }) => {
  const t = translations[lang];
  const mapRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const markersLayerRef = useRef<any>(null);
  
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [discoveryResult, setDiscoveryResult] = useState<MapDiscoveryResult | null>(null);
  
  const [viewMode, setViewMode] = useState<'national' | 'province'>('national');
  const [selectedProvince, setSelectedProvince] = useState<Place | null>(null); // For map context
  const [selectedAttraction, setSelectedAttraction] = useState<Attraction | null>(null); // For attraction detail sheet
  const [showAttractionDetail, setShowAttractionDetail] = useState(false); // Controls attraction detail sheet

  // AI Insight states
  const [culturalInsight, setCulturalInsight] = useState<string | null>(null);
  const [loadingInsight, setLoadingInsight] = useState(false);

  // Existing states for Province/City detail sheet
  const [selectedCity, setSelectedCity] = useState<any>(null); // For city/province detail sheet
  const [showSheet, setShowSheet] = useState(false); // Controls city/province detail sheet
  
  const [showDirections, setShowDirections] = useState(false);
  const [directionDest, setDirectionDest] = useState<{name: string, lat?: number, lng?: number} | null>(null);
  const [userLocation, setUserLocation] = useState<{lat: number, lng: number} | null>(null);
  const [currentDistance, setCurrentDistance] = useState<number | null>(null);
  const [aiAdvice, setAiAdvice] = useState<string>('');
  const [loadingAdvice, setLoadingAdvice] = useState(false);
  
  // Transport States
  const [vehicleType, setVehicleType] = useState<'bike' | 'car'>('car');
  const [showInstallGuide, setShowInstallGuide] = useState<string | null>(null);

  const VIETNAM_BOUNDS = [[8.0, 102.0], [24.0, 110.0]];

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    mapRef.current = L.map(containerRef.current, {
      center: [16.0, 107.5],
      zoom: 6,
      minZoom: 5.5,
      maxBounds: VIETNAM_BOUNDS,
      zoomControl: false, 
      attributionControl: false
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png').addTo(mapRef.current);
    markersLayerRef.current = L.layerGroup().addTo(mapRef.current);
    renderMarkers();

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        (err) => console.debug("Geolocation error:", err)
      );
    }

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!focusId || !mapRef.current) return;
    const place = VIETNAM_PLACES.find(p => p.id === focusId);
    if (place) {
      handleProvinceSelect(place);
      setSelectedCity(place);
      setShowSheet(true);
      return;
    }
    for (const p of VIETNAM_PLACES) {
      const attr = p.attractions.find(a => a.id === focusId);
      if (attr) {
        setSelectedProvince(p);
        setViewMode('province');
        handleAttractionSelect(attr);
        return;
      }
    }
  }, [focusId]);

  useEffect(() => {
    if (mapRef.current) {
      renderMarkers();
    }
  }, [viewMode, selectedProvince]);

  const renderMarkers = () => {
    if (!markersLayerRef.current) return;
    markersLayerRef.current.clearLayers();

    if (viewMode === 'national') {
      VIETNAM_PLACES.forEach(place => {
        const icon = L.divIcon({
          className: 'custom-div-icon',
          html: `<div class="w-6 h-6 bg-red-600 border-2 border-white rounded-full shadow-[0_5px_15px_rgba(220,38,38,0.4)] pulse-marker flex items-center justify-center"><div class="w-2 h-2 bg-white rounded-full"></div></div>`,
          iconSize: [24, 24]
        });
        const marker = L.marker([place.lat, place.lng], { icon });
        marker.on('click', () => {
          handleProvinceSelect(place);
          setSelectedCity(place);
          setShowSheet(true);
        });
        marker.bindTooltip(`<b>${place.name}</b>`, { direction: 'top', offset: [0, -10] });
        marker.addTo(markersLayerRef.current);
      });
    } else if (viewMode === 'province' && selectedProvince) {
      selectedProvince.attractions.forEach(attr => {
        const icon = L.divIcon({
          className: 'custom-div-icon',
          html: `<div class="w-8 h-8 bg-yellow-500 border-2 border-white rounded-2xl flex items-center justify-center shadow-[0_8px_20px_rgba(0,0,0,0.15)] transform rotate-45 transition-transform hover:scale-110 active:scale-95"><div class="-rotate-45 text-sm">📍</div></div>`,
          iconSize: [32, 32]
        });
        const marker = L.marker([attr.lat, attr.lng], { icon });
        marker.on('click', () => handleAttractionSelect(attr));
        marker.bindTooltip(`<b>${attr.name}</b>`, { direction: 'top', offset: [0, -15] });
        marker.addTo(markersLayerRef.current);
      });
    }
  };

  const handleProvinceSelect = (place: Place) => {
    setSelectedProvince(place);
    setViewMode('province');
    mapRef.current.flyTo([place.lat, place.lng], place.zoom, { duration: 1.5 });
    setSelectedAttraction(null);
    setShowAttractionDetail(false);
  };

  const handleAttractionSelect = (attr: Attraction) => {
    setSelectedAttraction(attr);
    setShowAttractionDetail(true);
    mapRef.current.flyTo([attr.lat, attr.lng], 17, { duration: 1.2 });
    setShowSheet(false);
    setSelectedCity(null);
    setCulturalInsight(null);
  };

  const handleGetInsight = async (placeName: string) => {
    setLoadingInsight(true);
    const insight = await getDestinationInsights(placeName, lang as Language);
    setCulturalInsight(insight);
    setLoadingInsight(false);
  };

  const goBackToNational = () => {
    setViewMode('national');
    setSelectedProvince(null);
    setSelectedAttraction(null);
    setShowAttractionDetail(false);
    setShowSheet(false);
    setSelectedCity(null);
    setCulturalInsight(null);
    mapRef.current.flyTo([16.0, 107.5], 6, { duration: 1.5 });
  };

  const handleNextAttraction = () => {
    if (!selectedProvince || !selectedAttraction) return;
    const currentIndex = selectedProvince.attractions.findIndex(a => a.id === selectedAttraction.id);
    const nextIndex = (currentIndex + 1) % selectedProvince.attractions.length;
    handleAttractionSelect(selectedProvince.attractions[nextIndex]);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setLoading(true);
    const location = (viewMode === 'province' && selectedProvince) ? { lat: selectedProvince.lat, lng: selectedProvince.lng } : undefined;
    const result = await searchVietnamPlaces(searchQuery, location, lang as Language);
    setDiscoveryResult(result);
    setLoading(false);
  };

  const handleOpenDirections = async (destName: string, destLat?: number, destLng?: number) => {
    setDirectionDest({ name: destName, lat: destLat, lng: destLng });
    setShowDirections(true);
    setAiAdvice('');
    setLoadingAdvice(true);
    
    let dist = 0;
    if (userLocation && destLat && destLng) {
      dist = calculateDistance(userLocation.lat, userLocation.lng, destLat, destLng);
      setCurrentDistance(dist);
    } else {
      setCurrentDistance(null);
    }
    
    const origin = userLocation ? `${userLocation.lat},${userLocation.lng}` : (lang === 'en' ? 'Current City' : 'Thành phố hiện tại');
    const advice = await getTransportAdvice(origin, destName, dist || 0, lang as Language);
    setAiAdvice(advice);
    setLoadingAdvice(false);
  };

  const getEmbedDirectionsUrl = (destName: string, destLat?: number, destLng?: number) => {
    const origin = userLocation ? `${userLocation.lat},${userLocation.lng}` : 'current+location';
    const destination = (destLat && destLng) ? `${destLat},${destLng}` : encodeURIComponent(destName);
    return `https://www.google.com/maps?saddr=${origin}&daddr=${destination}&output=embed`;
  };

  return (
    <div className="relative w-full h-[85vh] bg-slate-100 overflow-hidden shadow-2xl">
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Back Button */}
      <div className="absolute top-20 left-4 z-[1000] flex flex-col gap-2">
        {viewMode === 'province' && (
          <button 
            onClick={goBackToNational}
            className="bg-white/95 backdrop-blur-md px-4 py-2.5 rounded-2xl shadow-xl border border-slate-100 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-slate-700 active:scale-95 transition-all"
          >
            <svg className="w-4 h-4 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M15 19l-7-7 7-7" /></svg>
            {lang === 'en' ? 'National Map' : 'Quay lại'}
          </button>
        )}
      </div>

      {/* Search Bar */}
      <div className="absolute top-4 left-4 right-4 z-[1000]">
        <form onSubmit={handleSearch} className="flex items-center bg-white/95 backdrop-blur-xl rounded-2xl shadow-2xl p-2 border border-white/40">
          <div className="p-2 text-red-600">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
          </div>
          <input 
            type="text" 
            placeholder={viewMode === 'province' ? (lang === 'en' ? `Search in ${selectedProvince?.name}...` : `Tìm tại ${selectedProvince?.name}...`) : (lang === 'en' ? "Explore Vietnam..." : "Khám phá Việt Nam...")} 
            className="flex-grow bg-transparent border-none focus:ring-0 text-xs font-bold py-2 placeholder:text-slate-400"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <button type="submit" className="bg-red-600 text-white px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest shadow-lg shadow-red-200 active:scale-95 transition-all">
            {loading ? "..." : (lang === 'en' ? "Ask AI" : "Hỏi AI")}
          </button>
        </form>
      </div>

      {/* Discovery Results from AI */}
      {discoveryResult && (
        <div className="absolute bottom-6 left-4 right-4 z-[1000] bg-white/95 backdrop-blur-2xl rounded-[2.5rem] p-6 shadow-2xl animate-in slide-in-from-bottom duration-500 border border-slate-100">
          <div className="flex justify-between items-start mb-3">
            <h4 className="font-black text-slate-900 text-xs uppercase tracking-tighter">Kết quả từ Gemini AI</h4>
            <button onClick={() => setDiscoveryResult(null)} className="p-1.5 bg-slate-100 rounded-full text-slate-400">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>
          <p className="text-xs text-slate-600 mb-4 leading-relaxed line-clamp-2">{discoveryResult.text}</p>
          <div className="flex gap-2 overflow-x-auto no-scrollbar">
            {discoveryResult.places.map((p, i) => (
              <a key={i} href={p.uri} target="_blank" className="flex-shrink-0 bg-slate-900 text-white px-4 py-2.5 rounded-2xl text-[10px] font-bold shadow-lg flex items-center gap-2">
                📍 {p.title}
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Bottom Sheet (City Details) */}
      {showSheet && selectedCity && (
        <div className="absolute inset-0 z-[2000] bg-slate-900/40 backdrop-blur-[2px]" onClick={() => setShowSheet(false)}>
          <div 
            className="absolute bottom-0 left-0 right-0 bg-white rounded-t-[3.5rem] p-8 pb-32 shadow-[0_-20px_60px_rgba(0,0,0,0.3)] animate-in slide-in-from-bottom duration-500 max-h-[90vh] overflow-y-auto no-scrollbar"
            onClick={e => e.stopPropagation()}
          >
            <button 
              onClick={() => setShowSheet(false)}
              className="absolute top-6 right-8 p-3 bg-slate-100 hover:bg-slate-200 rounded-full text-slate-500 transition-colors z-[2010] shadow-sm active:scale-90"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
            <div className="w-12 h-1.5 bg-slate-200 rounded-full mx-auto mb-8"></div>
            <div className="flex gap-5 mb-8 pr-12">
              <img src={selectedCity.image} className="w-28 h-28 rounded-3xl object-cover shadow-2xl" />
              <div className="flex-grow pt-2">
                <h3 className="text-2xl font-black text-slate-900 leading-none mb-2">{selectedCity.name}</h3>
                <p className="text-[10px] font-bold text-red-600 uppercase tracking-widest mb-3">{selectedCity.region} • Khám phá</p>
                <p className="text-xs text-slate-500 italic leading-relaxed">"{selectedCity.description}"</p>
              </div>
            </div>

            {/* Cultural Insight Section - UPDATED TO NEW SPECS */}
            <div className="mb-8">
               <button 
                onClick={() => handleGetInsight(selectedCity.name)}
                disabled={loadingInsight}
                className="w-full bg-slate-900 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center justify-center gap-3 active:scale-95 transition-all shadow-xl disabled:opacity-50"
               >
                 {loadingInsight ? (
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                 ) : (
                    <span className="flex items-center gap-2">🇻🇳 <span className="font-bold">KHÁM PHÁ CỘI NGUỒN VĂN HÓA</span></span>
                 )}
               </button>
               {culturalInsight && (
                 <div className="mt-6 ai-insight-card p-8 rounded-[3rem] shadow-2xl animate-in zoom-in duration-500">
                    <div className="ai-insight-content whitespace-pre-wrap font-medium">
                        {culturalInsight}
                    </div>
                 </div>
               )}
            </div>

            {/* Attractions Section */}
            <div className="mb-8">
              <div className="flex items-center justify-between mb-4">
                <h4 className="text-sm font-black text-slate-900 uppercase tracking-tight">Địa danh không thể bỏ lỡ</h4>
                <span className="text-[10px] text-slate-400 font-bold">{selectedCity.attractions.length} điểm đến</span>
              </div>
              <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                {selectedCity.attractions.map((spot: any, idx: number) => (
                  <div key={idx} className="flex-shrink-0 w-40 group cursor-pointer" onClick={() => handleAttractionSelect(spot)}>
                    <div className="relative h-48 rounded-3xl overflow-hidden shadow-lg mb-2">
                      <img src={spot.image} alt={spot.name} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent"></div>
                      <div className="absolute bottom-3 left-3 right-3">
                         <p className="text-white font-bold text-[11px] leading-tight">{spot.name}</p>
                         <div className="flex items-center gap-1 mt-1">
                            <svg className="w-2.5 h-2.5 text-yellow-400" fill="currentColor" viewBox="0 0 20 20"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" /></svg>
                            <span className="text-white/80 text-[10px] font-bold">{spot.rating}</span>
                         </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-8">
              <div className="bg-slate-50 p-5 rounded-3xl border border-slate-100 shadow-inner">
                <p className="text-[9px] uppercase font-black text-slate-400 mb-2 tracking-widest">Đặc sản nổi bật</p>
                <div className="flex flex-wrap gap-1">
                   {selectedCity.specialties.slice(0, 3).map((s: string) => (
                     <span key={s} className="text-[10px] font-bold text-slate-700 bg-white px-2 py-0.5 rounded-lg shadow-sm">{s}</span>
                   ))}
                </div>
              </div>
              <div className="bg-red-50 p-5 rounded-3xl border border-red-100 shadow-inner">
                <p className="text-[9px] uppercase font-black text-red-400 mb-2 tracking-widest">Mùa du lịch</p>
                <p className="text-[11px] font-bold text-red-700">{selectedCity.bestTime}</p>
              </div>
            </div>

            <div className="flex gap-4">
              <button className="flex-grow bg-slate-900 text-white py-5 rounded-3xl font-black text-xs uppercase tracking-widest shadow-xl active:scale-95 transition-all">Chia sẻ địa điểm</button>
              <button className="bg-slate-100 p-5 rounded-3xl text-slate-500 hover:bg-slate-200 transition-colors"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" /></svg></button>
            </div>
          </div>
        </div>
      )}

      {/* Attraction Detail View */}
      {showAttractionDetail && selectedAttraction && (
        <div className="absolute inset-0 z-[2000] bg-slate-900/60 backdrop-blur-[4px] flex flex-col justify-end">
          <div className="absolute inset-0 -z-10" onClick={() => setShowAttractionDetail(false)}></div>
          <div className="w-full bg-white rounded-t-[3.5rem] shadow-[0_-20px_60px_rgba(0,0,0,0.4)] flex flex-col max-h-[90vh]">
            <div className="w-full flex justify-center py-4 shrink-0"><div className="w-12 h-1.5 bg-slate-200 rounded-full"></div></div>
            <div className="px-8 pb-4 flex justify-between items-center shrink-0">
              <div className="flex flex-col">
                <p className="text-[10px] font-black text-red-600 uppercase tracking-widest">{selectedAttraction.category}</p>
                <h3 className="text-2xl font-black text-slate-900 leading-tight">{selectedAttraction.name}</h3>
              </div>
              <button onClick={() => setShowAttractionDetail(false)} className="w-12 h-12 bg-slate-100 rounded-2xl flex items-center justify-center text-slate-400"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M6 18L18 6M6 6l12 12" /></svg></button>
            </div>
            <div className="flex-grow overflow-y-auto px-8 pb-32 no-scrollbar space-y-8">
              <div className="relative mb-2">
                <img src={selectedAttraction.image} className="w-full h-56 rounded-[2.5rem] object-cover shadow-xl" />
                <div className="absolute -bottom-4 right-6 bg-yellow-400 text-white px-5 py-2.5 rounded-2xl text-sm font-black shadow-xl border-4 border-white flex items-center gap-1">★ {selectedAttraction.rating}</div>
              </div>
              
              <button 
                onClick={() => handleGetInsight(selectedAttraction.name)}
                disabled={loadingInsight}
                className="w-full bg-slate-100 text-slate-900 py-4 rounded-2xl font-black text-xs uppercase tracking-widest flex items-center justify-center gap-3 active:scale-95 transition-all shadow-md border border-slate-200"
              >
                {loadingInsight ? (
                   <div className="w-4 h-4 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin"></div>
                ) : (
                   <span className="flex items-center gap-2">🇻🇳 <span className="font-black">Deep Insights with AI</span></span>
                )}
              </button>

              {culturalInsight && (
                <div className="ai-insight-card p-8 rounded-[3rem] shadow-inner overflow-hidden border border-slate-100">
                  <div className="ai-insight-content whitespace-pre-wrap font-medium">
                      {culturalInsight}
                  </div>
                </div>
              )}

              {selectedAttraction.goldenHours && (
                <div className="p-6 bg-yellow-50 rounded-[2.5rem] border border-yellow-100">
                  <div className="flex items-center gap-2 mb-4">
                    <span className="text-2xl">🌅</span>
                    <h4 className="font-black text-sm text-yellow-800 uppercase tracking-widest">{t.bestTimeTitle}</h4>
                  </div>
                  <div className="flex items-start gap-4">
                    <div className="bg-white px-4 py-3 rounded-2xl shadow-sm border border-yellow-200 shrink-0">
                      <p className="text-[10px] font-black text-yellow-600 uppercase mb-1">{t.bestDayTime}</p>
                      <p className="text-sm font-black text-yellow-900">{selectedAttraction.goldenHours}</p>
                    </div>
                    <div className="flex-grow">
                      <p className="text-xs text-yellow-800 font-bold leading-relaxed">{selectedAttraction.goldenHourReason}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="absolute bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-white via-white/95 to-transparent flex gap-3 shrink-0">
              <button onClick={handleNextAttraction} className="flex-grow bg-slate-900 text-white py-5 rounded-[2rem] font-black text-xs uppercase tracking-widest shadow-2xl active:scale-95 transition-all">
                {lang === 'en' ? 'Explore Next' : 'Điểm tiếp theo'}
              </button>
              <button onClick={() => handleOpenDirections(selectedAttraction.name, selectedAttraction.lat, selectedAttraction.lng)} className="w-20 bg-red-600 text-white py-5 rounded-[2rem] font-black shadow-xl active:scale-95 transition-all flex items-center justify-center">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Directions Overlay */}
      {showDirections && directionDest && (
        <div className="absolute inset-0 z-[3000] bg-slate-900 flex flex-col animate-in fade-in duration-300 overflow-hidden">
          <header className="shrink-0 bg-slate-900 p-4 pt-8 flex items-center justify-between border-b border-white/10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-red-600 rounded-xl flex items-center justify-center text-white"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /></svg></div>
              <div className="overflow-hidden">
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{lang === 'en' ? 'Directions to' : 'Chỉ đường tới'}</p>
                <h4 className="text-white font-black truncate text-sm">{directionDest.name}</h4>
              </div>
            </div>
            <button onClick={() => setShowDirections(false)} className="w-10 h-10 bg-white/10 rounded-xl flex items-center justify-center text-slate-400"><svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M6 18L18 6M6 6l12 12" /></svg></button>
          </header>
          
          <div className="flex-grow relative bg-slate-50 overflow-y-auto no-scrollbar pb-32">
            <div className="w-full h-72 shrink-0">
              <iframe src={getEmbedDirectionsUrl(directionDest.name, directionDest.lat, directionDest.lng)} className="w-full h-full border-none" allowFullScreen loading="lazy"></iframe>
            </div>
            
            <div className="p-6 space-y-8">
              {/* AI Recommendation Section */}
              <div className="bg-gradient-to-br from-indigo-700 to-slate-900 p-7 rounded-[3rem] shadow-2xl relative overflow-hidden">
                 <div className="relative z-10">
                    <div className="flex items-center gap-2 mb-3">
                      <span className="text-xl">🤖</span>
                      <h4 className="font-black text-sm text-indigo-200 uppercase tracking-widest">{t.transportAdvisory.aiRecommendation}</h4>
                    </div>
                    {loadingAdvice ? (
                      <div className="flex flex-col items-center justify-center gap-3 py-6">
                        <div className="w-8 h-8 border-4 border-indigo-200 border-t-white rounded-full animate-spin"></div>
                        <p className="text-base text-indigo-300 font-bold italic">{t.transportAdvisory.calculating}</p>
                      </div>
                    ) : (
                      <p className="text-sm text-white font-bold leading-relaxed">{aiAdvice}</p>
                    )}
                 </div>
              </div>

              {/* Ride Hailing Section */}
              <div className="bg-white p-6 rounded-[3rem] shadow-xl border border-slate-100">
                <div className="flex items-center gap-3 mb-6">
                  <span className="text-2xl">🚖</span>
                  <h4 className="font-black text-base text-slate-900">{t.transportAdvisory.rideHailing.label}</h4>
                </div>

                <div className="flex bg-slate-50 p-1.5 rounded-2xl mb-6 shadow-inner border border-slate-100">
                  <button 
                    onClick={() => setVehicleType('bike')}
                    className={`flex-grow py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${vehicleType === 'bike' ? 'bg-white text-red-600 shadow-md' : 'text-slate-400'}`}
                  >
                    🏍️ {t.vehicleType.motorbike}
                  </button>
                  <button 
                    onClick={() => setVehicleType('car')}
                    className={`flex-grow py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${vehicleType === 'car' ? 'bg-white text-red-600 shadow-md' : 'text-slate-400'}`}
                  >
                    🚕 {t.vehicleType.car}
                  </button>
                </div>
                
                <div className="space-y-4">
                  {t.transportAdvisory.rideHailing.apps.map((app: any) => {
                    const price = vehicleType === 'bike' ? app.prices.bike : app.prices.car;
                    return (
                      <div key={app.name} className="flex flex-col bg-slate-50/50 border border-slate-100 p-5 rounded-3xl shadow-sm transition-all hover:shadow-md">
                        <div className="flex items-center justify-between gap-4 mb-3">
                          <div className="flex items-center gap-4">
                             <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-white text-lg ${app.color.split(' ')[0]}`}>{app.name[0]}</div>
                             <div>
                                <p className="font-black text-sm text-slate-900">{app.name} <span className="text-[9px] text-slate-400 font-bold ml-1">({app.tag})</span></p>
                                <p className="text-[11px] text-red-600 font-black mt-0.5">{price}</p>
                             </div>
                          </div>
                          <div className="flex flex-col gap-2 shrink-0">
                            <button 
                              onClick={() => setShowInstallGuide(app.name)}
                              className="bg-slate-100 text-slate-600 px-4 py-2.5 rounded-xl text-[9px] font-black uppercase tracking-widest active:scale-95"
                            >
                              {t.downloadApp}
                            </button>
                            <a 
                              href={app.url} 
                              target="_blank" 
                              rel="noopener noreferrer" 
                              className="bg-slate-900 text-white px-4 py-2.5 rounded-xl text-[9px] font-black uppercase tracking-widest active:scale-95 text-center shadow-lg"
                            >
                              {t.openApp}
                            </a>
                          </div>
                        </div>
                        <p className="text-[10px] text-slate-400 italic pt-2 border-t border-slate-200/50">{app.desc}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Traditional Taxi Section */}
              <div className="bg-white p-6 rounded-[3rem] shadow-xl border border-slate-100">
                <div className="flex items-center gap-3 mb-6">
                  <span className="text-2xl">☎️</span>
                  <h4 className="font-black text-base text-slate-900">{t.transportAdvisory.traditionalTaxi.label}</h4>
                </div>
                <div className="grid grid-cols-1 gap-4">
                  {t.transportAdvisory.traditionalTaxi.brands.map((brand: any) => (
                    <div key={brand.name} className="bg-slate-50 p-5 rounded-[2.5rem] border border-slate-100 flex flex-col gap-4 shadow-sm">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-white text-xl shrink-0 ${brand.color}`}>
                            {brand.icon}
                          </div>
                          <div>
                            <h5 className="font-black text-sm text-slate-900">{brand.name}</h5>
                            <p className="text-[11px] font-black text-red-600">{brand.phone}</p>
                          </div>
                        </div>
                        <a 
                          href={`tel:${brand.phone.replace(/[^0-9]/g, '')}`}
                          className="bg-red-600 text-white px-6 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest active:scale-95"
                        >
                          Gọi ngay
                        </a>
                      </div>
                      <p className="text-[10px] text-slate-400 italic px-1 border-t border-slate-200/30 pt-2">{brand.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Public Transport Section */}
              <div className="bg-white p-6 rounded-[3rem] shadow-xl border border-slate-100">
                <div className="flex items-center gap-3 mb-6">
                  <span className="text-2xl">🚌</span>
                  <h4 className="font-black text-base text-slate-900">{t.transportAdvisory.publicTransport.label}</h4>
                </div>
                <div className="space-y-4">
                  {Object.entries(t.transportAdvisory.publicTransport.categories).map(([key, cat]: [string, any]) => (
                    <div key={key} className="bg-slate-50 p-5 rounded-[2.5rem] border border-slate-100 shadow-sm">
                      <div className="flex items-center justify-between gap-3 mb-3">
                         <div className="flex items-center gap-3 overflow-hidden">
                           <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-white shrink-0 ${key === 'vinbus' ? 'bg-green-700' : key === 'airport' ? 'bg-orange-500' : 'bg-blue-600'}`}>
                             {key === 'vinbus' ? '⚡' : key === 'airport' ? '✈️' : '🚌'}
                           </div>
                           <div className="overflow-hidden">
                             <h5 className="font-black text-sm text-slate-900 truncate">{cat.name}</h5>
                             <p className="text-[11px] font-black text-blue-600">{cat.price}</p>
                           </div>
                         </div>
                         <a href={t.transportAdvisory.bus.link} target="_blank" className="bg-blue-600 text-white px-4 py-2.5 rounded-xl text-[9px] font-black uppercase tracking-tight active:scale-95 shadow-md">Tìm tuyến</a>
                      </div>
                      <p className="text-[10px] text-slate-500 font-medium leading-relaxed mt-2 border-t border-slate-200/50 pt-2">{cat.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
          
          <footer className="shrink-0 p-6 bg-slate-900 border-t border-white/10">
            <button onClick={() => setShowDirections(false)} className="w-full bg-white text-slate-900 py-5 rounded-[2rem] font-black text-xs uppercase tracking-[0.3em] active:scale-95 transition-all">Đóng</button>
          </footer>

          {/* Installation Guide Modal */}
          {showInstallGuide && (
            <div className="absolute inset-0 z-[11000] bg-black/80 backdrop-blur-xl flex items-center justify-center p-6 animate-in fade-in duration-300">
              <div className="bg-white w-full max-w-xs rounded-[3.5rem] p-8 shadow-2xl relative animate-in zoom-in duration-300">
                <button onClick={() => setShowInstallGuide(null)} className="absolute top-6 right-6 w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center text-slate-400">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
                <div className="text-center mb-6">
                  <p className="text-red-600 text-[10px] font-black uppercase tracking-[0.3em] mb-2">HƯỚNG DẪN TẢI APP</p>
                  <h3 className="text-3xl font-black text-slate-900">{showInstallGuide}</h3>
                </div>
                <div className="space-y-4">
                  {t.installSteps.map((step: string, i: number) => (
                    <div key={i} className="flex gap-4 items-start p-4 bg-slate-50 rounded-2xl border border-slate-100">
                      <span className="w-7 h-7 bg-slate-900 text-white text-[11px] font-black flex items-center justify-center rounded-lg shrink-0">{i + 1}</span>
                      <p className="text-[11px] font-bold text-slate-700 leading-relaxed">{step}</p>
                    </div>
                  ))}
                </div>
                <button onClick={() => setShowInstallGuide(null)} className="w-full mt-8 bg-slate-900 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest active:scale-95">Xong</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default VietnamMap;
