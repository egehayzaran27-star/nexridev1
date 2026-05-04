import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useStore } from '../store/useStore';
import { useNavigation } from '@react-navigation/native';

export default function ProfileScreen() {
  const user = useStore((state) => state.user);
  const logout = useStore((state) => state.logout);
  const navigation = useNavigation();

  const handleLogout = () => {
    Alert.alert('Çıkış', 'Çıkış yapmak istediğinize emin misiniz?', [
      { text: 'Vazgeç' },
      { text: 'Çıkış Yap', onPress: () => { logout(); }}
    ]);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
      <View style={styles.header}>
        <View style={styles.avatarLarge}>
          <Text style={styles.avatarTextLarge}>{user?.firstName?.charAt(0) || 'U'}</Text>
        </View>
        <Text style={styles.name}>{user?.firstName} {user?.lastName}</Text>
        <Text style={styles.email}>{user?.email}</Text>
      </View>

      <View style={styles.menu}>
        <Text style={styles.menuTitle}>Panel Değiştir</Text>
        {(user?.role === 'driver' || user?.isDriver || user?.role === 'admin') && (
          <>
            <TouchableOpacity 
              style={[styles.menuItem, { borderColor: '#f59e0b', borderWidth: 1 }]} 
              onPress={() => navigation.navigate('DriverMain')}
            >
              <Ionicons name="speedometer-outline" size={20} color="#f59e0b" />
              <Text style={[styles.menuText, { color: '#f59e0b' }]}>Sürücü Paneline Geç</Text>
              <Ionicons name="chevron-forward" size={18} color="#f59e0b" />
            </TouchableOpacity>

            <TouchableOpacity 
              style={[styles.menuItem, { borderColor: '#3b82f6', borderWidth: 1, marginTop: 5 }]} 
              onPress={() => navigation.navigate('Main')}
            >
              <Ionicons name="person-outline" size={20} color="#3b82f6" />
              <Text style={[styles.menuText, { color: '#3b82f6' }]}>Yolcu Paneline Dön</Text>
              <Ionicons name="chevron-forward" size={18} color="#3b82f6" />
            </TouchableOpacity>
          </>
        )}

        {(user?.role === 'admin' || user?.email === 'egehayzaran27@gmail.com' || user?.email === 'sıdkıhayzaran@gmail.com') && (
          <TouchableOpacity 
            style={[styles.menuItem, { borderColor: '#10b981', borderWidth: 1, marginTop: 5 }]} 
            onPress={() => navigation.navigate('Admin')}
          >
            <Ionicons name="shield-checkmark-outline" size={20} color="#10b981" />
            <Text style={[styles.menuText, { color: '#10b981' }]}>Yönetim Paneli (Admin)</Text>
            <Ionicons name="chevron-forward" size={18} color="#10b981" />
          </TouchableOpacity>
        )}

        {(user?.role !== 'admin') && (
          <TouchableOpacity style={styles.menuItem} onPress={() => navigation.navigate('DriverApplication')}>
            <Ionicons name="car-outline" size={20} color="#f59e0b" />
            <Text style={styles.menuText}>
              {(user?.role === 'driver' || user?.isDriver) ? 'Sürücü Başvurum / Belgelerim' : 'NexRide Sürücüsü Ol'}
            </Text>
            <Ionicons name="chevron-forward" size={18} color="#ccc" />
          </TouchableOpacity>
        )}

        <Text style={styles.menuTitle}>Kurumsal</Text>
        <TouchableOpacity style={styles.menuItem} onPress={() => Alert.alert('Hakkımızda', 'NexRide, şehir içi ulaşımı kolaylaştıran yeni nesil bir ulaşım platformudur.')}>
          <Ionicons name="information-circle-outline" size={20} color="#000" />
          <Text style={styles.menuText}>Hakkımızda</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.menuItem} onPress={() => Alert.alert('Yardım & Destek', 'Destek ekibimize destek@nexride.com adresinden ulaşabilirsiniz.')}>
          <Ionicons name="help-buoy-outline" size={20} color="#000" />
          <Text style={styles.menuText}>Yardım & Destek</Text>
        </TouchableOpacity>

        <TouchableOpacity style={[styles.menuItem, { marginTop: 20 }]} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={20} color="red" />
          <Text style={[styles.menuText, { color: 'red' }]}>Çıkış Yap</Text>
        </TouchableOpacity>
      </View>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f9f9f9' },
  header: { backgroundColor: '#000', padding: 40, alignItems: 'center', borderBottomLeftRadius: 30, borderBottomRightRadius: 30 },
  avatarLarge: { width: 80, height: 80, borderRadius: 40, backgroundColor: '#f59e0b', justifyContent: 'center', alignItems: 'center' },
  avatarTextLarge: { fontSize: 32, fontWeight: 'bold', color: '#000' },
  name: { color: '#fff', fontSize: 22, fontWeight: 'bold', marginTop: 15 },
  email: { color: '#aaa', fontSize: 14 },
  menu: { padding: 20 },
  menuTitle: { fontSize: 12, fontWeight: 'bold', color: '#999', textTransform: 'uppercase', marginBottom: 15, marginTop: 15, letterSpacing: 1 },
  menuItem: { backgroundColor: '#fff', padding: 18, borderRadius: 15, flexDirection: 'row', alignItems: 'center', marginBottom: 10, elevation: 2 },
  menuText: { flex: 1, marginLeft: 15, fontSize: 16, fontWeight: '500' },
});
