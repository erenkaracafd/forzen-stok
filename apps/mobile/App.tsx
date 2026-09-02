import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type { Product, Supplier } from '@peder/contracts';
import { createProduct, createSupplier, searchProducts, searchSuppliers } from './src/api';
import {
  cacheProducts,
  cacheSuppliers,
  initializeLocalDatabase,
  searchCachedProducts,
  searchCachedSuppliers
} from './src/localStore';
import { strings, USER_LOCALE } from './src/i18n';

type Section = 'products' | 'suppliers';
type Result = Product | Supplier;

export default function App() {
  const [section, setSection] = useState<Section>('products');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [initializing, setInitializing] = useState(true);
  const [initializationFailed, setInitializationFailed] = useState(false);

  const prepareLocalDatabase = async (): Promise<void> => {
    setInitializing(true);
    setInitializationFailed(false);
    try {
      await initializeLocalDatabase();
    } catch {
      setInitializationFailed(true);
    } finally {
      setInitializing(false);
    }
  };

  useEffect(() => {
    void prepareLocalDatabase();
  }, []);

  const runSearch = async (): Promise<void> => {
    setLoading(true);
    try {
      const data = section === 'products' ? await searchProducts(query) : await searchSuppliers(query);
      setResults(data);
      setOffline(false);
      try {
        if (section === 'products') await cacheProducts(data as Product[]);
        else await cacheSuppliers(data as Supplier[]);
      } catch {
        Alert.alert(strings.cacheFailedTitle, strings.cacheFailedMessage);
      }
    } catch {
      try {
        const cached = section === 'products' ? await searchCachedProducts(query) : await searchCachedSuppliers(query);
        setResults(cached);
        setOffline(true);
      } catch {
        setResults([]);
        Alert.alert(strings.searchFailedTitle, strings.searchFailedMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  const save = async (): Promise<void> => {
    if (!name.trim()) return;
    try {
      if (section === 'products') {
        const productCode = code.trim();
        await createProduct(productCode ? { name: name.trim(), primaryCode: productCode } : { name: name.trim() });
      } else {
        const taxNumber = code.trim();
        await createSupplier(taxNumber ? { name: name.trim(), taxNumber } : { name: name.trim() });
      }
      setModalVisible(false);
      setName('');
      setCode('');
      await runSearch();
    } catch {
      Alert.alert(strings.saveFailedTitle, strings.saveFailedMessage);
    }
  };

  const changeSection = (next: Section): void => {
    setSection(next);
    setResults([]);
    setQuery('');
    setOffline(false);
  };

  if (initializing) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        <View style={styles.centeredState}>
          <ActivityIndicator color="#18594a" />
          <Text style={styles.stateMessage}>{strings.initializing}</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (initializationFailed) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        <View style={styles.centeredState}>
          <Text style={styles.stateTitle}>{strings.initializationFailedTitle}</Text>
          <Text style={styles.stateMessage}>{strings.initializationFailedMessage}</Text>
          <Pressable style={styles.retryButton} onPress={() => void prepareLocalDatabase()}>
            <Text style={styles.retryButtonText}>{strings.retry}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <View style={styles.container}>
        <Text style={styles.eyebrow}>{strings.appName.toLocaleUpperCase(USER_LOCALE)}</Text>
        <Text style={styles.title}>{strings.title}</Text>
        <Text style={styles.subtitle}>{strings.subtitle}</Text>

        <View style={styles.tabs}>
          <Tab label={strings.products} active={section === 'products'} onPress={() => changeSection('products')} />
          <Tab label={strings.suppliers} active={section === 'suppliers'} onPress={() => changeSection('suppliers')} />
        </View>

        <View style={styles.searchRow}>
          <TextInput
            accessibilityLabel={strings.searchAccessibilityLabel}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => void runSearch()}
            placeholder={section === 'products' ? strings.productSearchPlaceholder : strings.supplierSearchPlaceholder}
            style={styles.searchInput}
            returnKeyType="search"
          />
          <Pressable style={styles.searchButton} onPress={() => void runSearch()}>
            <Text style={styles.searchButtonText}>{strings.search}</Text>
          </Pressable>
        </View>

        {offline && <Text style={styles.offline}>{strings.offlineNotice}</Text>}
        {loading ? <ActivityIndicator style={styles.loader} color="#18594a" /> : (
          <FlatList
            data={results}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            ListEmptyComponent={<Text style={styles.empty}>{strings.emptyResults}</Text>}
            renderItem={({ item }) => (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>{item.name}</Text>
                <Text style={styles.cardMeta}>{'primaryCode' in item ? item.primaryCode ?? strings.noProductCode : item.taxNumber ?? strings.noTaxNumber}</Text>
              </View>
            )}
          />
        )}

        <Pressable style={styles.addButton} onPress={() => setModalVisible(true)}>
          <Text style={styles.addButtonText}>+ {section === 'products' ? strings.addProduct : strings.addSupplier}</Text>
        </Pressable>
      </View>

      <Modal transparent animationType="slide" visible={modalVisible} onRequestClose={() => setModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{section === 'products' ? strings.newProduct : strings.newSupplier}</Text>
            <TextInput value={name} onChangeText={setName} placeholder={strings.namePlaceholder} style={styles.modalInput} autoFocus />
            <TextInput
              value={code}
              onChangeText={setCode}
              placeholder={section === 'products' ? strings.productCodeOptional : strings.taxNumberOptional}
              style={styles.modalInput}
            />
            <Pressable style={styles.saveButton} onPress={() => void save()}><Text style={styles.saveButtonText}>{strings.save}</Text></Pressable>
            <Pressable style={styles.cancelButton} onPress={() => setModalVisible(false)}><Text>{strings.cancel}</Text></Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function Tab({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.tab, active && styles.activeTab]} onPress={onPress}>
      <Text style={[styles.tabText, active && styles.activeTabText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#f4f2e9' },
  centeredState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  stateTitle: { color: '#173f36', fontSize: 22, fontWeight: '800', textAlign: 'center' },
  stateMessage: { color: '#53645f', fontSize: 16, marginTop: 10, textAlign: 'center' },
  retryButton: { backgroundColor: '#18594a', borderRadius: 13, marginTop: 20, paddingHorizontal: 24, paddingVertical: 14 },
  retryButtonText: { color: '#fff', fontWeight: '800' },
  container: { flex: 1, paddingHorizontal: 20, paddingTop: 24 },
  eyebrow: { color: '#a14b2b', fontWeight: '800', letterSpacing: 2, fontSize: 12 },
  title: { color: '#173f36', fontSize: 34, fontWeight: '800', marginTop: 6 },
  subtitle: { color: '#53645f', fontSize: 16, marginTop: 4, marginBottom: 24 },
  tabs: { flexDirection: 'row', backgroundColor: '#e4e1d5', borderRadius: 14, padding: 4 },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center', borderRadius: 11 },
  activeTab: { backgroundColor: '#ffffff' },
  tabText: { color: '#66736f', fontWeight: '700' },
  activeTabText: { color: '#173f36' },
  searchRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  searchInput: { flex: 1, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 16, fontSize: 16, minHeight: 52 },
  searchButton: { backgroundColor: '#18594a', borderRadius: 14, minWidth: 68, alignItems: 'center', justifyContent: 'center' },
  searchButtonText: { color: '#fff', fontWeight: '800' },
  offline: { color: '#9a5a20', backgroundColor: '#f7e8c9', padding: 10, borderRadius: 10, marginTop: 12 },
  loader: { marginTop: 40 },
  list: { paddingVertical: 16, paddingBottom: 100, gap: 10 },
  empty: { textAlign: 'center', color: '#77827f', marginTop: 50 },
  card: { backgroundColor: '#fff', padding: 17, borderRadius: 14, borderWidth: 1, borderColor: '#e5e2d9' },
  cardTitle: { color: '#173f36', fontWeight: '800', fontSize: 17 },
  cardMeta: { color: '#74807c', marginTop: 4 },
  addButton: { position: 'absolute', left: 20, right: 20, bottom: 18, backgroundColor: '#a14b2b', borderRadius: 16, padding: 17, alignItems: 'center' },
  addButtonText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(10,25,21,0.4)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#f8f7f1', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 38 },
  modalTitle: { color: '#173f36', fontSize: 24, fontWeight: '800', marginBottom: 16 },
  modalInput: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#ddd9ce', borderRadius: 12, padding: 15, fontSize: 16, marginBottom: 12 },
  saveButton: { backgroundColor: '#18594a', borderRadius: 13, padding: 16, alignItems: 'center' },
  saveButtonText: { color: '#fff', fontWeight: '800' },
  cancelButton: { alignItems: 'center', padding: 15, marginTop: 4 }
});
