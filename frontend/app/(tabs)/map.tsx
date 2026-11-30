import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  RefreshControl,
  Modal,
  Platform,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  fetchJsonWithBackend,
  getDeviceId,
  isBackendConfigured,
  listMapLocationsLocally,
  MapLocation,
} from '@/lib/appSupport';
import { useBeginnerGuideTarget } from '@/lib/BeginnerGuideContext';
import { RACING_FONT, RACING_THEME } from '@/lib/appTheme';
import { useAppCanvasDimensions } from '@/lib/appCanvas';
import {
  AccessibilityModeButton,
  AccessibilityText as Text,
  AccessibilityTextInput,
} from '@/lib/accessibilityMode';

const KERN_COUNTY_MAP_HTML = `<!doctype html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
    <link
      rel="stylesheet"
      href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
      integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="
      crossorigin=""
    />
    <style>
      html, body, #map { width: 100%; height: 100%; margin: 0; background: #0E1013; }
      .location-marker {
        display: flex;
        width: 28px;
        height: 28px;
        align-items: center;
        justify-content: center;
        border: 2px solid #FFF8E8;
        border-radius: 50%;
        color: #FFF8E8;
        font: bold 12px sans-serif;
        box-shadow: 0 1px 5px rgba(0, 0, 0, .7);
      }
      .focused-marker {
        display: flex;
        width: 36px;
        height: 36px;
        align-items: center;
        justify-content: center;
        border: 3px solid #FFFFFF;
        border-radius: 50%;
        background: #F04452;
        color: #FFFFFF;
        font: bold 18px sans-serif;
        box-shadow: 0 1px 8px rgba(0, 0, 0, .9);
      }
      .leaflet-popup-content-wrapper, .leaflet-popup-tip { background: #191B20; color: #FFF8E8; }
      .leaflet-control-attribution { font-size: 9px; }
      #map-error {
        display: none;
        position: absolute;
        z-index: 1000;
        top: 10px;
        left: 50%;
        transform: translateX(-50%);
        padding: 6px 10px;
        border-radius: 6px;
        background: rgba(11, 20, 24, .9);
        color: #FFF8E8;
        font: 12px sans-serif;
        white-space: nowrap;
      }
      .leaflet-control-layers {
        border: 1px solid #565B64 !important;
        border-radius: 8px !important;
        background: #191B20 !important;
        color: #FFF8E8 !important;
      }
      .leaflet-control-layers label {
        color: #FFF8E8;
      }
    </style>
  </head>
  <body>
    <div id="map"></div>
    <div id="map-error">Map tiles are unavailable. Check your internet connection.</div>
    <script>
      window.addEventListener('error', () => {
        const error = document.getElementById('map-error');
        if (error) error.style.display = 'block';
      });
    </script>
    <script
      src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
      integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo="
      crossorigin=""
    ></script>
    <script>
      const kernCountyCenter = [35.35, -118.73];
      const map = L.map('map', {
        zoomControl: false,
        scrollWheelZoom: true,
        touchZoom: true,
        doubleClickZoom: true
      }).setView(kernCountyCenter, 8);
      const streetLayer = L.tileLayer(
        'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap contributors'
        }
      ).addTo(map);
      const satelliteLayer = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 19,
          attribution: 'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community'
        }
      );
      L.control.layers(
        { 'Street map': streetLayer, 'Satellite': satelliteLayer },
        undefined,
        { position: 'topleft', collapsed: true }
      ).addTo(map);
      const markers = L.layerGroup().addTo(map);
      streetLayer.on('tileerror', () => {
        document.getElementById('map-error').style.display = 'block';
      });
      streetLayer.on('tileload', () => {
        document.getElementById('map-error').style.display = 'none';
      });

      window.updateKernCountyMap = ({
        center,
        zoom,
        locations,
        userLocation,
        focusedJump,
        searchResult
      }) => {
        map.setView(center, zoom);
        markers.clearLayers();

        locations.forEach((location, index) => {
          if (focusedJump && focusedJump.id === location.id) return;
          const color = location.is_shared ? '#F04452' : '#D7192D';
          const icon = L.divIcon({
            className: '',
            html: '<div class="location-marker" style="background:' + color + '">' + (index + 1) + '</div>',
            iconSize: [32, 32],
            iconAnchor: [16, 16]
          });
          const marker = L.marker([location.latitude, location.longitude], { icon }).addTo(markers);
          const popup = document.createElement('span');
          popup.textContent = location.name;
          marker.bindPopup(popup);
          marker.on('click', () => {
            const message = JSON.stringify({ type: 'select', id: location.id });
            if (window.ReactNativeWebView) {
              window.ReactNativeWebView.postMessage(message);
            } else {
              window.parent.postMessage(message, '*');
            }
          });
        });

        if (focusedJump) {
          const icon = L.divIcon({
            className: '',
            html: '<div class="focused-marker"><span aria-hidden="true">★</span></div>',
            iconSize: [42, 42],
            iconAnchor: [21, 21]
          });
          const focusedMarker = L.marker(
            [focusedJump.latitude, focusedJump.longitude],
            { icon, zIndexOffset: 1000 }
          ).addTo(markers);
          const popup = document.createElement('span');
          popup.textContent = focusedJump.name;
          focusedMarker.bindPopup(popup).openPopup();
        }

        if (userLocation) {
          L.circleMarker([userLocation.latitude, userLocation.longitude], {
            radius: 8,
            color: '#FFF8E8',
            weight: 2,
            fillColor: '#82B6FF',
            fillOpacity: 1
          }).bindPopup('You are here').addTo(markers);
        }

        if (searchResult) {
          L.circleMarker([searchResult.latitude, searchResult.longitude], {
            radius: 9,
            color: '#FFF8E8',
            weight: 3,
            fillColor: '#F04452',
            fillOpacity: 1
          }).bindPopup(searchResult.name).addTo(markers).openPopup();
        }
      };

      window.addEventListener('message', (event) => {
        if (event.data && event.data.type === 'update') {
          window.updateKernCountyMap(event.data.payload);
        }
      });
      window.addEventListener('load', () => setTimeout(() => map.invalidateSize(), 100));
    </script>
  </body>
</html>`;

export default function MapScreen() {
  const { width, height } = useAppCanvasDimensions();
  const isCompactPhone = Math.min(width, height) <= 430;
  const mapGuideTarget = useBeginnerGuideTarget('map');
  const router = useRouter();
  const params = useLocalSearchParams<{
    focusLat?: string;
    focusLng?: string;
    focusName?: string;
    focusId?: string;
  }>();
  const focusedJump = useMemo(() => {
    const latitude = Number(params.focusLat);
    const longitude = Number(params.focusLng);
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    ) {
      return null;
    }

    return {
      id: params.focusId,
      name: params.focusName || 'Selected saved jump',
      latitude,
      longitude,
    };
  }, [params.focusId, params.focusLat, params.focusLng, params.focusName]);
  const focusKey = focusedJump
    ? `${focusedJump.id ?? ''}:${focusedJump.latitude}:${focusedJump.longitude}`
    : '';
  const [previousFocusKey, setPreviousFocusKey] = useState(focusKey);
  const [locations, setLocations] = useState<MapLocation[]>([]);
  const [locationIndex, setLocationIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [selectedLocation, setSelectedLocation] = useState<MapLocation | null>(null);
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number }>({ lat: 35.35, lng: -118.73 });
  const [mapZoom, setMapZoom] = useState(8);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMessage, setSearchMessage] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<{
    latitude: number;
    longitude: number;
    name: string;
  } | null>(null);
  const isMountedRef = useRef(true);
  const mapWebViewRef = useRef<WebView<object>>(null);
  const mapIframeRef = useRef<HTMLIFrameElement | null>(null);
  const isMapLoadedRef = useRef(false);

  if (focusKey !== previousFocusKey) {
    setPreviousFocusKey(focusKey);
    if (focusedJump) {
      setMapZoom(16);
      setSelectedLocation(null);
    }
  }

  const updateKernCountyMap = useCallback(() => {
    if (!isMapLoadedRef.current) {
      return;
    }

    const mapData = JSON.stringify({
      center: focusedJump
        ? [focusedJump.latitude, focusedJump.longitude]
        : [mapCenter.lat, mapCenter.lng],
      zoom: mapZoom,
      locations: locations.map(({ id, latitude, longitude, name, is_shared }) => ({
        id,
        latitude,
        longitude,
        name,
        is_shared,
      })),
      userLocation,
      focusedJump,
      searchResult,
    }).replace(/</g, '\\u003c');

    if (Platform.OS === 'web') {
      mapIframeRef.current?.contentWindow?.postMessage(
        { type: 'update', payload: JSON.parse(mapData) },
        '*'
      );
    } else {
      mapWebViewRef.current?.injectJavaScript(
        `window.updateKernCountyMap(${mapData}); true;`
      );
    }
  }, [focusedJump, locations, mapCenter, mapZoom, searchResult, userLocation]);

  useEffect(() => {
    updateKernCountyMap();
  }, [updateKernCountyMap]);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      return;
    }

    const handleMapMessage = (event: MessageEvent) => {
      if (event.source !== mapIframeRef.current?.contentWindow) {
        return;
      }

      try {
        const message = JSON.parse(event.data as string) as { type?: string; id?: string };
        if (message.type === 'select' && message.id) {
          const location = locations.find((item) => item.id === message.id);
          if (location) {
            setSelectedLocation(location);
          }
        }
      } catch (error) {
        console.error('Could not read map interaction:', error);
      }
    };

    window.addEventListener('message', handleMapMessage);
    return () => window.removeEventListener('message', handleMapMessage);
  }, [locations]);

  const fetchLocations = useCallback(async () => {
    try {
      let data: MapLocation[];
      const deviceId = await getDeviceId();

      if (isBackendConfigured) {
        try {
          data = await fetchJsonWithBackend<MapLocation[]>(
            `/api/map-locations?device_id=${encodeURIComponent(deviceId)}`
          );
        } catch {
          data = await listMapLocationsLocally();
        }
      } else {
        data = await listMapLocationsLocally();
      }

      if (!isMountedRef.current) {
        return;
      }

      setLocations(data);
      
    } catch (error) {
      console.error('Error fetching locations:', error);
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  const getUserLocation = useCallback(async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status === 'granted') {
      try {
        const location = await Location.getCurrentPositionAsync({});
        if (!isMountedRef.current) {
          return;
        }

        setUserLocation({
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        });
        setMapCenter({
          lat: location.coords.latitude,
          lng: location.coords.longitude,
        });
        setMapZoom(8);
      } catch (error) {
        console.log('Error getting location:', error);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    const task = requestIdleCallback(() => {
      void fetchLocations();
    });

    return () => {
      cancelIdleCallback(task);
      isMountedRef.current = false;
    };
  }, [fetchLocations]);

  const clearFocusedJump = useCallback(() => {
    router.setParams({
      focusLat: undefined,
      focusLng: undefined,
      focusName: undefined,
      focusId: undefined,
    });
  }, [router]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchLocations();
  }, [fetchLocations]);

  const searchMap = useCallback(async () => {
    const query = searchQuery.trim();
    if (!query) {
      setSearchMessage('Enter a place or address in Kern County.');
      return;
    }

    const savedMatch = locations.find((location) =>
      `${location.name} ${location.address ?? ''}`.toLowerCase().includes(query.toLowerCase())
    );
    setSelectedLocation(null);
    if (savedMatch) {
      clearFocusedJump();
      setSearchResult({
        latitude: savedMatch.latitude,
        longitude: savedMatch.longitude,
        name: savedMatch.name,
      });
      setMapCenter({ lat: savedMatch.latitude, lng: savedMatch.longitude });
      setMapZoom(13);
      setSearchMessage(`Showing saved location: ${savedMatch.name}`);
      return;
    }

    setIsSearching(true);
    setSearchMessage('');
    setSearchResult(null);
    try {
      const searchParams = new URLSearchParams({
        format: 'jsonv2',
        q: `${query}, Kern County, California`,
        viewbox: '-120.2,36.0,-117.4,34.7',
        bounded: '1',
        limit: '1',
      });
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?${searchParams.toString()}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!response.ok) {
        throw new Error(`Place search failed (HTTP ${response.status}).`);
      }
      const results: { lat: string; lon: string; display_name: string }[] = await response.json();
      const result = results[0];
      const latitude = result ? Number(result.lat) : NaN;
      const longitude = result ? Number(result.lon) : NaN;
      if (
        !result ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 ||
        Math.abs(longitude) > 180
      ) {
        setSearchMessage('No matching place found in Kern County.');
        return;
      }

      clearFocusedJump();
      setSearchResult({
        latitude,
        longitude,
        name: result.display_name.split(',').slice(0, 2).join(','),
      });
      setMapCenter({ lat: latitude, lng: longitude });
      setMapZoom(13);
      setSearchMessage(`Found: ${result.display_name}`);
    } catch (error) {
      setSearchMessage(
        error instanceof Error
          ? `${error.message} Try a saved location or check your connection.`
          : 'Place search failed. Check your connection and try again.'
      );
    } finally {
      setIsSearching(false);
    }
  }, [clearFocusedJump, locations, searchQuery]);

  const showKernCounty = () => {
    clearFocusedJump();
    setSelectedLocation(null);
    setSearchResult(null);
    setMapCenter({ lat: 35.35, lng: -118.73 });
    setMapZoom(8);
    setSearchMessage('Showing Kern County.');
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const renderCountyMap = () => {
    return (
      <View
        ref={mapGuideTarget.ref}
        onLayout={mapGuideTarget.onLayout}
        collapsable={false}
        style={[styles.mapContainer, isCompactPhone && styles.compactMapContainer]}
      >
        {Platform.OS === 'web' ? (
          React.createElement('iframe', {
            ref: mapIframeRef,
            title: 'Zoomable Kern County map',
            srcDoc: KERN_COUNTY_MAP_HTML,
            onLoad: () => {
              isMapLoadedRef.current = true;
              updateKernCountyMap();
            },
            style: {
              width: '100%',
              height: '100%',
              border: 0,
              borderRadius: 12,
            },
          })
        ) : (
          <WebView<object>
            ref={mapWebViewRef}
            source={{ html: KERN_COUNTY_MAP_HTML }}
            style={styles.mapWebView}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            scrollEnabled={false}
            nestedScrollEnabled
            onLoadEnd={() => {
              isMapLoadedRef.current = true;
              updateKernCountyMap();
            }}
            onMessage={(event) => {
              try {
                const message = JSON.parse(event.nativeEvent.data) as { type?: string; id?: string };
                if (message.type === 'select' && message.id) {
                  const location = locations.find((item) => item.id === message.id);
                  if (location) {
                    setSelectedLocation(location);
                  }
                }
              } catch (error) {
                console.error('Could not read map interaction:', error);
              }
            }}
          />
        )}
        
        {/* Map controls */}
        <View style={styles.mapControls}>
          <TouchableOpacity
            style={styles.mapControlButton}
            onPress={() => setMapZoom(Math.min(mapZoom + 1, 19))}
          >
            <Ionicons name="add" size={20} color={RACING_THEME.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.mapControlButton}
            onPress={() => setMapZoom(Math.max(mapZoom - 1, 1))}
          >
            <Ionicons name="remove" size={20} color={RACING_THEME.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.mapControlButton}
            onPress={() => {
              clearFocusedJump();
              void getUserLocation();
            }}
          >
            <Ionicons name="locate" size={20} color="#82B6FF" />
          </TouchableOpacity>
        </View>
        
        {/* Legend */}
        <View style={styles.mapLegend}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: RACING_THEME.primary }]} />
            <Text style={styles.legendText}>Private</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: RACING_THEME.accent }]} />
            <Text style={styles.legendText}>Shared</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#82B6FF' }]} />
            <Text style={styles.legendText}>You</Text>
          </View>
        </View>
      </View>
    );
  };

  const renderLocationCard = (loc: MapLocation, index: number) => (
    <TouchableOpacity
      key={loc.id}
      style={[
        styles.locationCard,
        isCompactPhone && styles.compactLocationCard,
        selectedLocation?.id === loc.id && styles.locationCardSelected,
      ]}
      onPress={() => {
        clearFocusedJump();
        setSelectedLocation(loc);
        setSearchResult(null);
        setMapCenter({ lat: loc.latitude, lng: loc.longitude });
        setMapZoom(8);
      }}
    >
      <View style={styles.locationCardHeader}>
        <View style={[styles.locationNumber, { backgroundColor: loc.is_shared ? RACING_THEME.accent : RACING_THEME.primary }]}>
          <Text style={styles.locationNumberText}>{index + 1}</Text>
        </View>
        <View style={styles.locationInfo}>
          <Text style={styles.locationName}>{loc.name}</Text>
          <Text style={styles.locationAddress}>
            {loc.address || `${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`}
          </Text>
        </View>
        {loc.is_shared && (
          <View style={styles.sharedBadgeSmall}>
            <Ionicons name="share-social" size={10} color={RACING_THEME.text} />
          </View>
        )}
      </View>
      
      <View style={styles.locationStats}>
        <View style={styles.locationStat}>
          <Ionicons name="speedometer" size={14} color={RACING_THEME.accent} />
          <Text style={styles.locationStatText}>{loc.required_speed_mph} mph</Text>
        </View>
        <View style={styles.locationStat}>
          <Ionicons name="resize" size={14} color={RACING_THEME.accent} />
          <Text style={styles.locationStatText}>{loc.gap_distance} ft</Text>
        </View>
        <View style={styles.locationStat}>
          <Ionicons name="trending-up" size={14} color={RACING_THEME.accent} />
          <Text style={styles.locationStatText}>{loc.ramp_angle}°</Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  const visibleLocationIndex = Math.min(locationIndex, Math.max(0, locations.length - 1));

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      
      {/* Header */}
      <View style={[styles.header, isCompactPhone && styles.compactHeader]}>
        <View style={styles.headerTitleRow}>
          <Text style={styles.title}>EXPLORE</Text>
          <AccessibilityModeButton />
        </View>
        <Text style={styles.subtitle}>{locations.length} saved locations</Text>
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={RACING_THEME.primary} />
          <Text style={styles.loadingText}>Loading map data...</Text>
        </View>
      ) : (
        <ScrollView
          style={styles.scrollView}
          scrollEnabled={!isCompactPhone}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={RACING_THEME.primary}
            />
          }
        >
          <View style={[styles.searchSection, isCompactPhone && styles.compactSearchSection]}>
            <View style={styles.searchRow}>
              <Ionicons name="search" size={19} color={RACING_THEME.textMuted} />
              <AccessibilityTextInput
                accessibilityLabel="Search places in Kern County"
                onChangeText={setSearchQuery}
                onSubmitEditing={() => void searchMap()}
                placeholder="Search Kern County"
                placeholderTextColor={RACING_THEME.textMuted}
                returnKeyType="search"
                style={styles.searchInput}
                value={searchQuery}
              />
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Search Kern County"
                disabled={isSearching}
                onPress={() => void searchMap()}
                style={styles.searchButton}
              >
                {isSearching ? (
                  <ActivityIndicator size="small" color={RACING_THEME.text} />
                ) : (
                  <Ionicons name="arrow-forward" size={19} color={RACING_THEME.text} />
                )}
              </TouchableOpacity>
            </View>
            <View style={styles.searchDetails}>
              <Text style={styles.searchAttribution}>Map & search © OpenStreetMap</Text>
              <TouchableOpacity onPress={showKernCounty} accessibilityRole="button">
                <Text style={styles.countyButtonText}>Show all Kern County</Text>
              </TouchableOpacity>
            </View>
            {!!searchMessage && (
              <Text accessibilityLiveRegion="polite" style={styles.searchMessage}>
                {searchMessage}
              </Text>
            )}
          </View>

          {/* Zoomable Kern County Map */}
          {renderCountyMap()}
          
          {/* Location List */}
          {locations.length > 0 ? (
            <View style={[styles.locationsList, isCompactPhone && styles.compactLocationsList]}>
              {isCompactPhone ? (
                <>
                  <View style={styles.compactLocationPager}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Previous saved location"
                      disabled={visibleLocationIndex === 0}
                      onPress={() => setLocationIndex(Math.max(0, visibleLocationIndex - 1))}
                    >
                      <Ionicons
                        name="chevron-back"
                        size={22}
                        color={visibleLocationIndex === 0 ? RACING_THEME.textMuted : RACING_THEME.accent}
                      />
                    </TouchableOpacity>
                    <Text style={[styles.sectionTitle, styles.compactSectionTitle]}>
                      LOCATION {visibleLocationIndex + 1} OF {locations.length}
                    </Text>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Next saved location"
                      disabled={visibleLocationIndex >= locations.length - 1}
                      onPress={() => setLocationIndex(Math.min(locations.length - 1, visibleLocationIndex + 1))}
                    >
                      <Ionicons
                        name="chevron-forward"
                        size={22}
                        color={visibleLocationIndex >= locations.length - 1 ? RACING_THEME.textMuted : RACING_THEME.accent}
                      />
                    </TouchableOpacity>
                  </View>
                  {renderLocationCard(
                    locations[visibleLocationIndex],
                    visibleLocationIndex
                  )}
                </>
              ) : (
                <>
                  <Text style={styles.sectionTitle}>All Locations</Text>
                  {locations.map((loc, index) => renderLocationCard(loc, index))}
                </>
              )}
            </View>
          ) : (
            <View style={styles.emptyContainer}>
              <Ionicons name="map-outline" size={48} color={RACING_THEME.border} />
              <Text style={styles.emptyText}>No locations saved</Text>
              <Text style={styles.emptySubtext}>
                Save a calculation with location enabled to see it on the map
              </Text>
            </View>
          )}
        </ScrollView>
      )}

      {/* Selected Location Details Modal */}
      <Modal
        visible={!!selectedLocation}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setSelectedLocation(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{selectedLocation?.name}</Text>
              <TouchableOpacity onPress={() => setSelectedLocation(null)}>
                <Ionicons name="close" size={24} color={RACING_THEME.text} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody}>
              {selectedLocation && (
                <>
                  {/* Location */}
                  <View style={styles.modalSection}>
                    <View style={styles.modalSectionHeader}>
                      <Ionicons name="location" size={18} color={RACING_THEME.accent} />
                      <Text style={styles.modalSectionTitle}>Location</Text>
                    </View>
                    <Text style={styles.modalText}>
                      {selectedLocation.address || 
                        `${selectedLocation.latitude.toFixed(6)}, ${selectedLocation.longitude.toFixed(6)}`}
                    </Text>
                  </View>

                  {/* Jump Stats */}
                  <View style={styles.modalSection}>
                    <View style={styles.modalSectionHeader}>
                      <Ionicons name="stats-chart" size={18} color={RACING_THEME.accent} />
                      <Text style={styles.modalSectionTitle}>Jump Stats</Text>
                    </View>
                    <View style={styles.modalStatsGrid}>
                      <View style={styles.modalStatItem}>
                        <Text style={styles.modalStatValue}>{selectedLocation.required_speed_mph}</Text>
                        <Text style={styles.modalStatLabel}>mph</Text>
                      </View>
                      <View style={styles.modalStatItem}>
                        <Text style={styles.modalStatValue}>{selectedLocation.gap_distance}</Text>
                        <Text style={styles.modalStatLabel}>ft gap</Text>
                      </View>
                      <View style={styles.modalStatItem}>
                        <Text style={styles.modalStatValue}>{selectedLocation.ramp_angle}</Text>
                        <Text style={styles.modalStatLabel}>degrees</Text>
                      </View>
                    </View>
                  </View>

                  {/* Share Info */}
                  {selectedLocation.is_shared && selectedLocation.share_code && (
                    <View style={styles.modalSection}>
                      <View style={styles.modalSectionHeader}>
                        <Ionicons name="share-social" size={18} color={RACING_THEME.accent} />
                        <Text style={styles.modalSectionTitle}>Shared</Text>
                      </View>
                      <View style={styles.shareCodeDisplay}>
                        <Text style={styles.shareCodeLabel}>Share Code:</Text>
                        <Text style={styles.shareCodeValue}>{selectedLocation.share_code}</Text>
                      </View>
                    </View>
                  )}

                  {/* Date */}
                  <View style={styles.modalSection}>
                    <View style={styles.modalSectionHeader}>
                      <Ionicons name="calendar" size={18} color={RACING_THEME.textSecondary} />
                      <Text style={styles.modalSectionTitle}>Created</Text>
                    </View>
                    <Text style={styles.modalText}>{formatDate(selectedLocation.created_at)}</Text>
                  </View>
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: RACING_THEME.background,
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    backgroundColor: RACING_THEME.background,
    borderBottomWidth: 2,
    borderBottomColor: RACING_THEME.borderSubtle,
  },
  compactHeader: {
    paddingVertical: 1,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
  },
  subtitle: {
    fontSize: 14,
    color: RACING_THEME.textSecondary,
    marginTop: 4,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: RACING_THEME.textSecondary,
    marginTop: 12,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  emptyText: {
    color: RACING_THEME.textSecondary,
    fontSize: 18,
    marginTop: 16,
    fontWeight: '600',
  },
  emptySubtext: {
    color: RACING_THEME.textMuted,
    fontSize: 14,
    marginTop: 8,
    textAlign: 'center',
  },
  scrollView: {
    flex: 1,
  },
  searchSection: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 8,
  },
  compactSearchSection: {
    paddingTop: 8,
    paddingBottom: 4,
  },
  searchRow: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 14,
    paddingRight: 5,
    borderWidth: 1,
    borderColor: RACING_THEME.border,
    borderRadius: 12,
    backgroundColor: RACING_THEME.surface,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 10,
    color: RACING_THEME.text,
    fontSize: 15,
  },
  searchButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    backgroundColor: RACING_THEME.primary,
  },
  searchDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 8,
  },
  searchAttribution: {
    color: RACING_THEME.textMuted,
    fontSize: 11,
  },
  countyButtonText: {
    color: RACING_THEME.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  searchMessage: {
    marginTop: 8,
    color: RACING_THEME.textSecondary,
    fontSize: 12,
  },
  mapContainer: {
    margin: 20,
    marginBottom: 0,
    position: 'relative',
    height: 380,
  },
  compactMapContainer: {
    marginHorizontal: 12,
    height: 230,
  },
  mapWebView: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
    overflow: 'hidden',
  },
  mapControls: {
    position: 'absolute',
    right: 10,
    top: 10,
    gap: 8,
  },
  mapControlButton: {
    backgroundColor: RACING_THEME.surfaceRaised,
    width: 36,
    height: 36,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: RACING_THEME.border,
  },
  mapLegend: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 20,
    marginTop: 12,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendText: {
    color: RACING_THEME.textSecondary,
    fontSize: 12,
  },
  locationsList: {
    padding: 20,
  },
  compactLocationsList: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 8,
  },
  compactLocationPager: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: RACING_THEME.text,
    marginBottom: 16,
    fontFamily: RACING_FONT.display,
  },
  compactSectionTitle: {
    marginBottom: 0,
    fontSize: 13,
  },
  locationCard: {
    backgroundColor: RACING_THEME.surface,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  compactLocationCard: {
    padding: 10,
    marginBottom: 0,
  },
  locationCardSelected: {
    borderColor: RACING_THEME.primary,
  },
  locationCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  locationNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  locationNumberText: {
    color: RACING_THEME.text,
    fontWeight: 'bold',
    fontSize: 12,
  },
  locationInfo: {
    flex: 1,
  },
  locationName: {
    color: RACING_THEME.text,
    fontSize: 16,
    fontWeight: '600',
  },
  locationAddress: {
    color: RACING_THEME.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  sharedBadgeSmall: {
    backgroundColor: RACING_THEME.primary,
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  locationStats: {
    flexDirection: 'row',
    gap: 16,
  },
  locationStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  locationStatText: {
    color: RACING_THEME.textSecondary,
    fontSize: 13,
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(3, 12, 16, 0.84)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: RACING_THEME.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '70%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: RACING_THEME.border,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: RACING_THEME.text,
    fontFamily: RACING_FONT.display,
  },
  modalBody: {
    padding: 20,
  },
  modalSection: {
    marginBottom: 20,
  },
  modalSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  modalSectionTitle: {
    color: RACING_THEME.text,
    fontSize: 16,
    fontWeight: '600',
  },
  modalText: {
    color: RACING_THEME.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  modalStatsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: RACING_THEME.surfaceRaised,
    borderRadius: 12,
    padding: 16,
  },
  modalStatItem: {
    alignItems: 'center',
  },
  modalStatValue: {
    color: RACING_THEME.accent,
    fontSize: 24,
    fontWeight: 'bold',
  },
  modalStatLabel: {
    color: RACING_THEME.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  shareCodeDisplay: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: RACING_THEME.surfaceRaised,
    borderRadius: 10,
    padding: 12,
  },
  shareCodeLabel: {
    color: RACING_THEME.textSecondary,
    fontSize: 14,
    marginRight: 8,
  },
  shareCodeValue: {
    color: RACING_THEME.accent,
    fontSize: 18,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
});
