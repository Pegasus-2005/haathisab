import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Navigation } from 'lucide-react';

const formatRupee = (val) => {
  if (val === undefined || val === null || isNaN(val)) return '₹0';
  return '₹' + Math.round(val).toLocaleString('en-IN');
};

export default function RouteMap({ analysis, crop, quantity, quality }) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || !analysis?.farmer_coords) return;

    // Clean up previous map instance for React 18 StrictMode safety
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    const farmer = analysis.farmer_coords;
    const winner = analysis.winner;
    const trap = analysis.highest_raw_option;
    const mandis = analysis.mandi_locations || [];

    const map = L.map(container, {
      center: [farmer.lat, farmer.lon],
      zoom: 9,
      scrollWheelZoom: false,
      attributionControl: true
    });
    mapInstanceRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18
    }).addTo(map);

    const boundsPoints = [[farmer.lat, farmer.lon]];

    // Helper to build custom divIcon pins
    const createPin = (bgColor, borderColor, labelText, pulse = false) =>
      L.divIcon({
        className: 'ks-custom-pin',
        html: `
          <div style="display:flex;align-items:center;gap:4px;transform:translate(-10px,-10px);">
            <div style="width:16px;height:16px;border-radius:9999px;background:${bgColor};border:2.5px solid ${borderColor};box-shadow:0 2px 6px rgba(0,0,0,0.35);${pulse ? 'outline:4px solid rgba(16,185,129,0.28);' : ''}"></div>
            ${labelText ? `<span style="background:rgba(255,255,255,0.95);color:#1c1917;font-size:10px;font-weight:700;padding:1px 6px;border-radius:6px;border:1px solid #d6d3d1;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,0.12);">${labelText}</span>` : ''}
          </div>
        `,
        iconSize: [16, 16],
        iconAnchor: [8, 8]
      });

    // 1. Farmer Cluster Marker
    const isFarmGateWin = winner?.type === 'REVERSE_AUCTION' && (winner?.distance_km ?? 0) === 0;
    const farmerMarker = L.marker([farmer.lat, farmer.lon], {
      icon: createPin('#14532d', '#ffffff', 'Farm Cluster', isFarmGateWin),
      zIndexOffset: 500
    }).addTo(map);

    farmerMarker.bindTooltip(
      `<div style="font-family:sans-serif;font-size:11px;line-height:1.4;">
        <strong>${farmer.name}</strong><br/>
        Harvest: ${quantity} qtl ${crop} (${quality})<br/>
        ${isFarmGateWin ? '<span style="color:#047857;font-weight:700;">★ Winning Farm-Gate Direct Pickup (0 km)</span>' : 'Origin Cluster'}
      </div>`,
      { direction: 'top', offset: [0, -8] }
    );

    // 2. Plot All Evaluated Mandis
    const winnerNameBase = winner?.option_name?.replace(' (Sell Today)', '').replace(' (Wait 3 Days)', '');
    const trapNameBase = trap?.option_name?.replace(' (Sell Today)', '').replace(' (Wait 3 Days)', '');

    mandis.forEach((m) => {
      const isWinnerMandi = winner?.type !== 'REVERSE_AUCTION' && m.name === winnerNameBase;
      const isTrapMandi = m.name === trapNameBase && trap?.option_name !== winner?.option_name;

      boundsPoints.push([m.lat, m.lon]);

      if (isWinnerMandi) {
        // Highlighted emerald route line
        L.polyline(
          [
            [farmer.lat, farmer.lon],
            [m.lat, m.lon]
          ],
          { color: '#059669', weight: 4, opacity: 0.9 }
        ).addTo(map);
      } else if (isTrapMandi) {
        // Dashed red/amber route line for Headline Price Trap
        L.polyline(
          [
            [farmer.lat, farmer.lon],
            [m.lat, m.lon]
          ],
          { color: '#dc2626', weight: 3, dashArray: '8, 8', opacity: 0.85 }
        ).addTo(map);
      }

      const pinColor = isWinnerMandi ? '#059669' : isTrapMandi ? '#dc2626' : '#57534e';
      const label = isWinnerMandi ? `★ ${m.name}` : isTrapMandi ? `⚠ ${m.name}` : '';
      const marker = L.marker([m.lat, m.lon], {
        icon: createPin(pinColor, '#ffffff', label, isWinnerMandi),
        zIndexOffset: isWinnerMandi ? 400 : isTrapMandi ? 300 : 100
      }).addTo(map);

      const displayListed = isWinnerMandi ? winner.listed_price : isTrapMandi ? trap.listed_price : m.listed_price;
      const displayTransport = isWinnerMandi ? winner.transport_cost : isTrapMandi ? trap.transport_cost : m.transport_cost;
      const displayNet = isWinnerMandi ? winner.net_realization : isTrapMandi ? trap.net_realization : m.net_realization;

      marker.bindTooltip(
        `<div style="font-family:sans-serif;font-size:11px;line-height:1.45;">
          <strong>${m.name}</strong>${isWinnerMandi ? ' <span style="color:#059669;">(Recommended)</span>' : isTrapMandi ? ' <span style="color:#dc2626;">(Headline Trap)</span>' : ''}<br/>
          Distance: <b>${m.distance_km} km</b><br/>
          Listed Rate: <b>${formatRupee(displayListed)}/qtl</b><br/>
          Transport Cost: <b>${formatRupee(displayTransport)}</b><br/>
          Net Cash in Hand: <b style="color:#14532d;">${formatRupee(displayNet)}</b>
        </div>`,
        { direction: 'top', offset: [0, -8] }
      );
    });

    // 3. Plot Collection Hub Direct Buyer if Winner or Trap is Collection Hub (>0 km)
    if (winner?.type === 'REVERSE_AUCTION' && winner.distance_km > 0 && winner.lat && winner.lon) {
      boundsPoints.push([winner.lat, winner.lon]);
      L.polyline(
        [
          [farmer.lat, farmer.lon],
          [winner.lat, winner.lon]
        ],
        { color: '#059669', weight: 4, opacity: 0.9 }
      ).addTo(map);

      L.marker([winner.lat, winner.lon], {
        icon: createPin('#059669', '#ffffff', `★ ${winner.option_name}`, true),
        zIndexOffset: 450
      })
        .addTo(map)
        .bindTooltip(
          `<div style="font-family:sans-serif;font-size:11px;line-height:1.45;">
            <strong>${winner.option_name}</strong> (Recommended)<br/>
            Distance: <b>${winner.distance_km} km</b><br/>
            Offer Rate: <b>${formatRupee(winner.listed_price)}/qtl</b><br/>
            Transport Cost: <b>${formatRupee(winner.transport_cost)}</b><br/>
            Net Cash in Hand: <b style="color:#14532d;">${formatRupee(winner.net_realization)}</b>
          </div>`,
          { direction: 'top', offset: [0, -8] }
        );
    }

    if (boundsPoints.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [40, 40], maxZoom: 11 });
    } else {
      map.setView([farmer.lat, farmer.lon], 10);
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [analysis, crop, quantity, quality]);

  if (!analysis?.farmer_coords) return null;

  return (
    <section className="bg-white rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] border border-stone-200/90">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 mb-4 border-b border-stone-100 gap-2">
        <div>
          <div className="flex items-center space-x-2">
            <Navigation className="w-5 h-5 text-[#14532d]" />
            <h3 className="text-base font-bold text-stone-900">
              West Bengal Mandi & Logistics Route Map
            </h3>
          </div>
          <p className="text-xs text-stone-500 mt-0.5">
            Interactive geospatial view comparing your farm cluster against regional APMC mandis and direct buyer pickup routes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-stone-600">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-1 rounded bg-emerald-600 inline-block"></span>
            Winning Route
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t-2 border-dashed border-rose-600 inline-block"></span>
            Price Trap Mandi
          </span>
          <span className="flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#14532d]" />
            Other APMC Mandis
          </span>
        </div>
      </div>

      <div className="relative z-0 isolate rounded-2xl overflow-hidden border border-stone-200">
        <div ref={mapContainerRef} className="w-full h-72 sm:h-80 bg-stone-100" />
      </div>
    </section>
  );
}
