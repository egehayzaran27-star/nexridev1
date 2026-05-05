import React from 'react';
import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export const MapView = ({ children, style }) => (
  <View style={[style, { backgroundColor: '#f3f4f6', justifyContent: 'center', alignItems: 'center' }]}>
    <Ionicons name="map-outline" size={48} color="#9ca3af" />
    <Text style={{ color: '#6b7280', marginTop: 10, fontWeight: 'bold' }}>Harita (Web Mock)</Text>
    {children}
  </View>
);

export const Marker = ({ children }) => <View>{children}</View>;
Marker.Animated = Marker;

export class AnimatedRegion {
  constructor(v) { Object.assign(this, v); }
  timing() { return { start: (cb) => cb && cb() }; }
}

export default MapView;
