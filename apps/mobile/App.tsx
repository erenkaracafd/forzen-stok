import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import type {
  Currency,
  Invoice,
  InvoiceItemReview,
  InvoiceWithItems,
  Product,
  ProductDetail,
  PurchaseRecord,
  PurchaseRecordWithComparison,
  Supplier,
  SupplierDetail
} from '@peder/contracts';
import {
  addInvoiceItem,
  archiveInvoice,
  archiveProduct,
  archiveSupplier,
  confirmInvoice,
  createProduct,
  createPurchase,
  createSupplier,
  createSupplierProduct,
  deleteInvoiceItem,
  getCurrencyRate,
  getInvoice,
  getInvoices,
  getProduct,
  getProductPurchases,
  getSupplier,
  getSupplierPurchases,
  reparseInvoice,
  searchProducts,
  searchSuppliers,
  updateInvoiceItem,
  updateProduct,
  updateSupplier,
  uploadInvoice
} from './src/api';
import {
  cacheProducts,
  cachePurchases,
  cacheSuppliers,
  getCachedPurchasesForProduct,
  getCachedPurchasesForSupplier,
  initializeLocalDatabase,
  searchCachedProducts,
  searchCachedSuppliers
} from './src/localStore';
import { strings, USER_LOCALE } from './src/i18n';

type Section = 'products' | 'suppliers' | 'invoices';
type Screen = 'list' | 'productDetail' | 'supplierDetail' | 'invoiceDetail';
type Result = Product | Supplier | Invoice;

export default function App() {
  const [screen, setScreen] = useState<Screen>('list');
  const [section, setSection] = useState<Section>('products');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [initializationFailed, setInitializationFailed] = useState(false);

  // Detail view state
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [productDetail, setProductDetail] = useState<ProductDetail | null>(null);
  const [productPurchases, setProductPurchases] = useState<PurchaseRecordWithComparison[]>([]);

  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);
  const [supplierDetail, setSupplierDetail] = useState<SupplierDetail | null>(null);
  const [supplierPurchases, setSupplierPurchases] = useState<PurchaseRecord[]>([]);

  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [invoiceDetail, setInvoiceDetail] = useState<InvoiceWithItems | null>(null);

  // Modals state
  const [createEntityModal, setCreateEntityModal] = useState(false);
  const [editEntityModal, setEditEntityModal] = useState(false);
  const [purchaseModal, setPurchaseModal] = useState(false);
  const [mappingModal, setMappingModal] = useState(false);
  const [uploadInvoiceModal, setUploadInvoiceModal] = useState(false);
  const [addItemModal, setAddItemModal] = useState(false);

  // Form fields
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formAliases, setFormAliases] = useState('');
  const [formNotes, setFormNotes] = useState('');

  // Purchase form fields
  const [purchaseSupplierId, setPurchaseSupplierId] = useState('');
  const [purchaseProductId, setPurchaseProductId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [purchaseQty, setPurchaseQty] = useState('1');
  const [purchaseUnit, setPurchaseUnit] = useState('adet');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [purchaseCurrency, setPurchaseCurrency] = useState<Currency>('TRY');
  const [purchaseExchangeRate, setPurchaseExchangeRate] = useState('1.0000');
  const [purchaseInvoiceNo, setPurchaseInvoiceNo] = useState('');
  const [purchaseNotes, setPurchaseNotes] = useState('');

  // Invoice Upload fields
  const [uploadSupplierId, setUploadSupplierId] = useState('');
  const [uploadInvoiceNo, setUploadInvoiceNo] = useState('');
  const [uploadInvoiceDate, setUploadInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [uploadCurrency, setUploadCurrency] = useState<Currency>('TRY');
  const [uploadFileBase64, setUploadFileBase64] = useState('');
  const [uploadFileName, setUploadFileName] = useState('');

  // Supplier product mapping form fields
  const [mapSupplierCode, setMapSupplierCode] = useState('');
  const [mapSupplierName, setMapSupplierName] = useState('');

  // Add Item to Invoice Form fields
  const [newItemName, setNewItemName] = useState('');
  const [newItemCode, setNewItemCode] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');
  const [newItemUnit, setNewItemUnit] = useState('adet');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [newItemCurrency, setNewItemCurrency] = useState<Currency>('TRY');

  // Available lists for pickers
  const [availableProducts, setAvailableProducts] = useState<Product[]>([]);
  const [availableSuppliers, setAvailableSuppliers] = useState<Supplier[]>([]);

  const prepareLocalDatabase = async (): Promise<void> => {
    setInitializing(true);
    setInitializationFailed(false);
    try {
      await initializeLocalDatabase();
      await runSearch();
    } catch (err) {
      console.warn('Local database initialization error:', err);
      try {
        await runSearch();
      } catch {
        setInitializationFailed(true);
      }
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
      if (section === 'products') {
        const data = await searchProducts(query);
        setResults(data);
        void cacheProducts(data);
      } else if (section === 'suppliers') {
        const data = await searchSuppliers(query);
        setResults(data);
        void cacheSuppliers(data);
      } else {
        const data = await getInvoices();
        const filtered = query.trim()
          ? data.filter((inv) =>
              (inv.invoiceNumber?.toLowerCase().includes(query.toLowerCase()) ?? false) ||
              (inv.supplierName?.toLowerCase().includes(query.toLowerCase()) ?? false)
            )
          : data;
        setResults(filtered);
      }
      setOffline(false);
    } catch {
      try {
        if (section === 'products') {
          setResults(await searchCachedProducts(query));
        } else if (section === 'suppliers') {
          setResults(await searchCachedSuppliers(query));
        } else {
          setResults([]);
        }
        setOffline(true);
      } catch {
        setResults([]);
        Alert.alert(strings.searchFailedTitle, strings.searchFailedMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  const loadPickers = async (): Promise<void> => {
    try {
      const [prods, supps] = await Promise.all([searchProducts(''), searchSuppliers('')]);
      setAvailableProducts(prods);
      setAvailableSuppliers(supps);
    } catch {
      try {
        const [pCached, sCached] = await Promise.all([searchCachedProducts(''), searchCachedSuppliers('')]);
        setAvailableProducts(pCached);
        setAvailableSuppliers(sCached);
      } catch {
        // ignore
      }
    }
  };

  const openProductDetail = async (productId: string): Promise<void> => {
    setSelectedProductId(productId);
    setScreen('productDetail');
    setLoading(true);
    try {
      const [detail, purchases] = await Promise.all([
        getProduct(productId),
        getProductPurchases(productId)
      ]);
      setProductDetail(detail);
      setProductPurchases(purchases);
      void cachePurchases(purchases);
    } catch {
      try {
        const cached = await getCachedPurchasesForProduct(productId);
        setProductPurchases(cached);
        setOffline(true);
      } catch {
        Alert.alert(strings.searchFailedTitle, strings.searchFailedMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  const openSupplierDetail = async (supplierId: string): Promise<void> => {
    setSelectedSupplierId(supplierId);
    setScreen('supplierDetail');
    setLoading(true);
    try {
      const [detail, purchases] = await Promise.all([
        getSupplier(supplierId),
        getSupplierPurchases(supplierId)
      ]);
      setSupplierDetail(detail);
      setSupplierPurchases(purchases);
      void cachePurchases(purchases);
    } catch {
      try {
        const cached = await getCachedPurchasesForSupplier(supplierId);
        setSupplierPurchases(cached);
        setOffline(true);
      } catch {
        Alert.alert(strings.searchFailedTitle, strings.searchFailedMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  const openInvoiceDetail = async (invoiceId: string): Promise<void> => {
    setSelectedInvoiceId(invoiceId);
    setScreen('invoiceDetail');
    setLoading(true);
    try {
      const detail = await getInvoice(invoiceId);
      setInvoiceDetail(detail);
    } catch {
      Alert.alert(strings.searchFailedTitle, strings.searchFailedMessage);
    } finally {
      setLoading(false);
    }
  };

  const saveEntity = async (): Promise<void> => {
    if (!formName.trim()) return;
    try {
      if (section === 'products') {
        const aliases = formAliases ? formAliases.split(',').map((s) => s.trim()).filter(Boolean) : [];
        await createProduct({
          name: formName.trim(),
          primaryCode: formCode.trim() || undefined,
          aliases: aliases.length ? aliases : undefined
        });
      } else {
        await createSupplier({
          name: formName.trim(),
          taxNumber: formCode.trim() || undefined,
          notes: formNotes.trim() || undefined
        });
      }
      setCreateEntityModal(false);
      setFormName('');
      setFormCode('');
      setFormAliases('');
      setFormNotes('');
      await runSearch();
    } catch {
      Alert.alert(strings.saveFailedTitle, strings.saveFailedMessage);
    }
  };

  const saveEntityEdit = async (): Promise<void> => {
    if (!formName.trim()) return;
    try {
      if (screen === 'productDetail' && selectedProductId) {
        const aliases = formAliases ? formAliases.split(',').map((s) => s.trim()).filter(Boolean) : [];
        await updateProduct(selectedProductId, {
          name: formName.trim(),
          primaryCode: formCode.trim() || null,
          aliases
        });
        await openProductDetail(selectedProductId);
      } else if (screen === 'supplierDetail' && selectedSupplierId) {
        await updateSupplier(selectedSupplierId, {
          name: formName.trim(),
          taxNumber: formCode.trim() || null,
          notes: formNotes.trim() || null
        });
        await openSupplierDetail(selectedSupplierId);
      }
      setEditEntityModal(false);
    } catch {
      Alert.alert(strings.saveFailedTitle, strings.saveFailedMessage);
    }
  };

  const confirmArchive = (): void => {
    Alert.alert(strings.archiveConfirmTitle, strings.archiveConfirmMessage, [
      { text: strings.cancel, style: 'cancel' },
      {
        text: strings.archive,
        style: 'destructive',
        onPress: async () => {
          try {
            if (screen === 'productDetail' && selectedProductId) {
              await archiveProduct(selectedProductId);
              setScreen('list');
              await runSearch();
            } else if (screen === 'supplierDetail' && selectedSupplierId) {
              await archiveSupplier(selectedSupplierId);
              setScreen('list');
              await runSearch();
            } else if (screen === 'invoiceDetail' && selectedInvoiceId) {
              await archiveInvoice(selectedInvoiceId);
              setScreen('list');
              await runSearch();
            }
          } catch {
            Alert.alert(strings.saveFailedTitle, strings.saveFailedMessage);
          }
        }
      }
    ]);
  };

  const openNewPurchase = async (): Promise<void> => {
    await loadPickers();
    if (screen === 'productDetail' && selectedProductId) {
      setPurchaseProductId(selectedProductId);
    } else {
      setPurchaseProductId(availableProducts[0]?.id ?? '');
    }
    if (screen === 'supplierDetail' && selectedSupplierId) {
      setPurchaseSupplierId(selectedSupplierId);
    } else {
      setPurchaseSupplierId(availableSuppliers[0]?.id ?? '');
    }
    setPurchaseDate(new Date().toISOString().slice(0, 10));
    setPurchaseQty('1');
    setPurchaseUnit('adet');
    setPurchasePrice('');
    setPurchaseCurrency('TRY');
    setPurchaseExchangeRate('1.0000');
    setPurchaseInvoiceNo('');
    setPurchaseNotes('');
    setPurchaseModal(true);
  };

  const handleCurrencyChange = async (currency: Currency): Promise<void> => {
    setPurchaseCurrency(currency);
    if (currency === 'TRY') {
      setPurchaseExchangeRate('1.0000');
    } else {
      try {
        const rateRecord = await getCurrencyRate(currency, 'TRY', purchaseDate);
        setPurchaseExchangeRate(rateRecord.rate);
      } catch {
        setPurchaseExchangeRate(currency === 'EUR' ? '42.0000' : '38.5000');
      }
    }
  };

  const savePurchase = async (): Promise<void> => {
    if (!purchaseProductId || !purchaseSupplierId || !purchasePrice.trim() || Number(purchasePrice) <= 0) {
      Alert.alert(strings.saveFailedTitle, 'Lütfen ürün, tedarikçi ve geçerli bir birim fiyat girin.');
      return;
    }

    try {
      await createPurchase({
        productId: purchaseProductId,
        supplierId: purchaseSupplierId,
        purchaseDate,
        quantity: purchaseQty.trim() || '1',
        unit: purchaseUnit.trim() || null,
        unitPrice: purchasePrice.trim(),
        currency: purchaseCurrency,
        manualExchangeRate: purchaseCurrency !== 'TRY' ? purchaseExchangeRate.trim() : undefined,
        invoiceNumber: purchaseInvoiceNo.trim() || null,
        notes: purchaseNotes.trim() || null
      });
      setPurchaseModal(false);

      if (screen === 'productDetail' && selectedProductId) {
        await openProductDetail(selectedProductId);
      } else if (screen === 'supplierDetail' && selectedSupplierId) {
        await openSupplierDetail(selectedSupplierId);
      } else {
        await runSearch();
      }
    } catch {
      Alert.alert(strings.saveFailedTitle, strings.saveFailedMessage);
    }
  };

  const saveSupplierProductMapping = async (): Promise<void> => {
    if (!mapSupplierCode.trim() || !mapSupplierName.trim()) {
      Alert.alert(strings.saveFailedTitle, 'Lütfen kod ve isim girin.');
      return;
    }

    try {
      const supplierId = screen === 'supplierDetail' ? selectedSupplierId : (supplierDetail?.id ?? availableSuppliers[0]?.id);
      const canonicalProductId = screen === 'productDetail' ? selectedProductId : (availableProducts[0]?.id ?? null);
      if (!supplierId) return;

      await createSupplierProduct(supplierId, {
        canonicalProductId,
        supplierProductCode: mapSupplierCode.trim(),
        supplierProductName: mapSupplierName.trim()
      });
      setMappingModal(false);
      setMapSupplierCode('');
      setMapSupplierName('');

      if (screen === 'productDetail' && selectedProductId) {
        await openProductDetail(selectedProductId);
      } else if (screen === 'supplierDetail' && selectedSupplierId) {
        await openSupplierDetail(selectedSupplierId);
      }
    } catch {
      Alert.alert(strings.saveFailedTitle, strings.saveFailedMessage);
    }
  };

function toBase64(str: string): string {
  if (typeof btoa === 'function') {
    return btoa(str);
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  let output = '';
  for (
    let block = 0, charCode, i = 0, map = chars;
    str.charAt(i | 0) || (map = '=', i % 1);
    output += map.charAt(63 & (block >> (8 - (i % 1) * 8)))
  ) {
    charCode = str.charCodeAt((i += 3 / 4));
    block = (block << 8) | charCode;
  }
  return output;
}

  const handlePickPdf = (): void => {
    if (typeof document !== 'undefined') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/pdf,.pdf';
      input.onchange = (e: Event) => {
        const target = e.target as HTMLInputElement;
        const file = target.files?.[0];
        if (!file) return;
        setUploadFileName(file.name);
        const reader = new FileReader();
        reader.onload = () => {
          const result = reader.result as string;
          const base64 = result.includes(',') ? result.split(',')[1] : result;
          setUploadFileBase64(base64 ?? '');
        };
        reader.readAsDataURL(file);
      };
      input.click();
    }
  };

  const handleReparse = async (): Promise<void> => {
    if (!selectedInvoiceId) return;
    setLoading(true);
    try {
      const refreshed = await reparseInvoice(selectedInvoiceId);
      setInvoiceDetail(refreshed);
    } catch {
      Alert.alert(strings.saveFailedTitle, 'Fatura yeniden ayrıştırılamadı.');
    } finally {
      setLoading(false);
    }
  };

  const handleUploadInvoice = async (useDemo = false): Promise<void> => {
    let base64Content = uploadFileBase64;
    let fileName = uploadFileName || 'fatura.pdf';

    if (useDemo || !base64Content) {
      // Create realistic Turkish GIB E-Arşiv sample invoice text
      const nowYear = new Date().getFullYear();
      const mockContent = `
        e-Arşiv Fatura
        BOSCH FREN SİSTEMLERİ SANAYİ VE TİCARET A.Ş.
        VKN: 1234567890
        Fatura No: GIB${nowYear}00000${Math.floor(1000 + Math.random() * 9000)}
        Fatura Tarihi: ${new Date().toLocaleDateString('tr-TR')}
        ETTN: e85e505a-5bf3-40e1-85bc-${Date.now().toString(16).padStart(12, '0')}

        Sıra No Mal Hizmet Miktar Birim Birim Fiyat Tutar
        1 FB-900 Fren Balatası Takımı 4 Adet 450,00 1.800,00
        2 HF-22 Hava Filtresi 10 Adet 120,00 1.200,00
        3 YAG-530 Motor Yağı Edge 5W-30 6 Adet 350,00 2.100,00

        Mal Hizmet Toplam Tutarı: 5.100,00 TL
        Toplam KDV: 1.020,00 TL
        Ödenecek Tutar: 6.120,00 TL
      `;
      base64Content = toBase64(mockContent);
      fileName = `gib_earsiv_${Date.now()}.pdf`;
    }

    try {
      const uploaded = await uploadInvoice({
        supplierId: uploadSupplierId || undefined,
        invoiceNumber: uploadInvoiceNo.trim() || undefined,
        invoiceDate: uploadInvoiceDate || undefined,
        currency: uploadCurrency,
        fileName,
        fileBase64: base64Content
      });

      setUploadInvoiceModal(false);
      setUploadFileBase64('');
      setUploadFileName('');
      await openInvoiceDetail(uploaded.id);
    } catch {
      Alert.alert(strings.saveFailedTitle, 'Fatura yüklenirken hata oluştu veya aynı PDF daha önce yüklendi.');
    }
  };

  const handleUpdateItem = async (itemId: string, updates: Partial<InvoiceItemReview>): Promise<void> => {
    if (!selectedInvoiceId) return;
    try {
      await updateInvoiceItem(selectedInvoiceId, itemId, updates);
      const refreshed = await getInvoice(selectedInvoiceId);
      setInvoiceDetail(refreshed);
    } catch {
      Alert.alert(strings.saveFailedTitle, strings.saveFailedMessage);
    }
  };

  const handleDeleteItem = async (itemId: string): Promise<void> => {
    if (!selectedInvoiceId) return;
    try {
      await deleteInvoiceItem(selectedInvoiceId, itemId);
      const refreshed = await getInvoice(selectedInvoiceId);
      setInvoiceDetail(refreshed);
    } catch {
      Alert.alert(strings.saveFailedTitle, strings.saveFailedMessage);
    }
  };

  const handleAddItemToInvoice = async (): Promise<void> => {
    if (!selectedInvoiceId || !newItemName.trim()) {
      Alert.alert(strings.saveFailedTitle, 'Lütfen ürün adı girin.');
      return;
    }

    try {
      await addInvoiceItem(selectedInvoiceId, {
        rawProductName: newItemName.trim(),
        rawProductCode: newItemCode.trim() || null,
        quantity: newItemQty.trim() || '1',
        unit: newItemUnit.trim() || 'adet',
        unitPrice: newItemPrice.trim() || null,
        currency: newItemCurrency
      });
      setAddItemModal(false);
      setNewItemName('');
      setNewItemCode('');
      setNewItemPrice('');
      const refreshed = await getInvoice(selectedInvoiceId);
      setInvoiceDetail(refreshed);
    } catch {
      Alert.alert(strings.saveFailedTitle, strings.saveFailedMessage);
    }
  };

  const handleConfirmInvoice = async (): Promise<void> => {
    if (!selectedInvoiceId || !invoiceDetail) return;

    // Check if any items are incomplete
    const hasIncomplete = invoiceDetail.items.some(
      (it) => !it.rawProductName?.trim() || !it.quantity || Number(it.quantity) <= 0 || !it.unitPrice || Number(it.unitPrice) < 0 || !it.currency
    );

    if (hasIncomplete) {
      Alert.alert(strings.saveFailedTitle, strings.confirmIncompleteWarning);
      return;
    }

    try {
      await confirmInvoice(selectedInvoiceId);
      Alert.alert(strings.confirmSuccessTitle, strings.confirmSuccessMessage);
      const refreshed = await getInvoice(selectedInvoiceId);
      setInvoiceDetail(refreshed);
    } catch (err: unknown) {
      Alert.alert(strings.saveFailedTitle, (err as Error).message || strings.confirmIncompleteWarning);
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

      {/* Screen 1: Main List View (Products / Suppliers / Invoices) */}
      {screen === 'list' && (
        <View style={styles.container}>
          <Text style={styles.eyebrow}>{strings.appName.toLocaleUpperCase(USER_LOCALE)}</Text>
          <Text style={styles.title}>{strings.title}</Text>
          <Text style={styles.subtitle}>{strings.subtitle}</Text>

          <View style={styles.tabs}>
            <Tab label={strings.products} active={section === 'products'} onPress={() => changeSection('products')} />
            <Tab label={strings.suppliers} active={section === 'suppliers'} onPress={() => changeSection('suppliers')} />
            <Tab label={strings.invoices} active={section === 'invoices'} onPress={() => changeSection('invoices')} />
          </View>

          <View style={styles.searchRow}>
            <TextInput
              accessibilityLabel={strings.searchAccessibilityLabel}
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={() => void runSearch()}
              placeholder={
                section === 'products'
                  ? strings.productSearchPlaceholder
                  : section === 'suppliers'
                  ? strings.supplierSearchPlaceholder
                  : strings.invoiceSearchPlaceholder
              }
              style={styles.searchInput}
              returnKeyType="search"
            />
            <Pressable style={styles.searchButton} onPress={() => void runSearch()}>
              <Text style={styles.searchButtonText}>{strings.search}</Text>
            </Pressable>
          </View>

          {offline && <Text style={styles.offline}>{strings.offlineNotice}</Text>}
          {loading ? (
            <ActivityIndicator style={styles.loader} color="#18594a" />
          ) : (
            <FlatList
              data={results}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.list}
              ListEmptyComponent={<Text style={styles.empty}>{strings.emptyResults}</Text>}
              renderItem={({ item }) => {
                if (section === 'invoices') {
                  const inv = item as Invoice;
                  const isConfirmed = inv.status === 'confirmed';
                  return (
                    <Pressable style={styles.card} onPress={() => void openInvoiceDetail(inv.id)}>
                      <View style={styles.cardHeader}>
                        <Text style={styles.cardTitle}>{inv.invoiceNumber ? `Fatura #${inv.invoiceNumber}` : 'Fatura (Numarasız)'}</Text>
                        <View style={[styles.statusBadge, isConfirmed ? styles.statusConfirmed : styles.statusNeedsReview]}>
                          <Text style={[styles.statusBadgeText, isConfirmed ? styles.statusConfirmedText : styles.statusNeedsReviewText]}>
                            {isConfirmed ? strings.invoiceStatusConfirmed : strings.invoiceStatusNeedsReview}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.cardMeta}>
                        {inv.supplierName ?? 'Bilinmeyen Tedarikçi'} • {inv.invoiceDate ?? inv.createdAt.slice(0, 10)} • {inv.itemsCount} Kalem
                      </Text>
                    </Pressable>
                  );
                }

                const entity = item as Product | Supplier;
                return (
                  <Pressable
                    style={styles.card}
                    onPress={() => {
                      if (section === 'products') void openProductDetail(entity.id);
                      else void openSupplierDetail(entity.id);
                    }}
                  >
                    <View style={styles.cardHeader}>
                      <Text style={styles.cardTitle}>{entity.name}</Text>
                      <Text style={styles.cardArrow}>›</Text>
                    </View>
                    <Text style={styles.cardMeta}>
                      {'primaryCode' in entity ? entity.primaryCode ?? strings.noProductCode : entity.taxNumber ?? strings.noTaxNumber}
                    </Text>
                  </Pressable>
                );
              }}
            />
          )}

          {section === 'invoices' ? (
            <Pressable
              style={styles.addButton}
              onPress={async () => {
                await loadPickers();
                setUploadInvoiceModal(true);
              }}
            >
              <Text style={styles.addButtonText}>+ {strings.uploadInvoice}</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.addButton} onPress={() => setCreateEntityModal(true)}>
              <Text style={styles.addButtonText}>+ {section === 'products' ? strings.addProduct : strings.addSupplier}</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* Screen 2: Product Detail */}
      {screen === 'productDetail' && productDetail && (
        <ScrollView style={styles.detailContainer} contentContainerStyle={{ paddingBottom: 120 }}>
          <View style={styles.detailHeader}>
            <Pressable style={styles.backButton} onPress={() => setScreen('list')}>
              <Text style={styles.backButtonText}>‹ {strings.back}</Text>
            </Pressable>
            <View style={styles.actionButtonsRow}>
              <Pressable
                style={styles.smallButton}
                onPress={() => {
                  setFormName(productDetail.name);
                  setFormCode(productDetail.primaryCode ?? '');
                  setFormAliases(productDetail.aliases.join(', '));
                  setEditEntityModal(true);
                }}
              >
                <Text style={styles.smallButtonText}>{strings.editProduct}</Text>
              </Pressable>
              <Pressable style={[styles.smallButton, styles.archiveSmallButton]} onPress={confirmArchive}>
                <Text style={[styles.smallButtonText, styles.archiveSmallButtonText]}>{strings.archive}</Text>
              </Pressable>
            </View>
          </View>

          <Text style={styles.detailTitle}>{productDetail.name}</Text>
          <Text style={styles.detailMeta}>{productDetail.primaryCode ?? strings.noProductCode}</Text>
          {productDetail.aliases.length > 0 && (
            <View style={styles.aliasesBadgeRow}>
              {productDetail.aliases.map((alias) => (
                <View key={alias} style={styles.aliasBadge}>
                  <Text style={styles.aliasBadgeText}>{alias}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Last Purchase Highlight Card */}
          {productDetail.latestPurchase ? (
            <View style={styles.highlightCard}>
              <View style={styles.highlightHeader}>
                <Text style={styles.highlightEyebrow}>{strings.lastPurchase}</Text>
                {productPurchases[0]?.comparison && (
                  <View style={[
                    styles.comparisonBadge,
                    productPurchases[0].comparison.direction === 'up' ? styles.comparisonBadgeUp :
                    productPurchases[0].comparison.direction === 'down' ? styles.comparisonBadgeDown : styles.comparisonBadgeNeutral
                  ]}>
                    <Text style={[
                      styles.comparisonBadgeText,
                      productPurchases[0].comparison.direction === 'up' ? styles.comparisonTextUp :
                      productPurchases[0].comparison.direction === 'down' ? styles.comparisonTextDown : styles.comparisonTextNeutral
                    ]}>
                      {productPurchases[0].comparison.direction === 'up' ? `↑ %${productPurchases[0].comparison.percentageChange}` :
                       productPurchases[0].comparison.direction === 'down' ? `↓ %${productPurchases[0].comparison.percentageChange}` : strings.priceSame}
                    </Text>
                  </View>
                )}
              </View>

              <Text style={styles.highlightPrice}>
                {productDetail.latestPurchase.unitPrice} {productDetail.latestPurchase.currency}
              </Text>
              {productDetail.latestPurchase.currency !== 'TRY' && (
                <Text style={styles.highlightTryPrice}>
                  ≈ {productDetail.latestPurchase.unitPriceTry} TRY (Kur: {productDetail.latestPurchase.exchangeRate})
                </Text>
              )}
              <Text style={styles.highlightSub}>
                {productDetail.latestPurchase.supplierName} • {productDetail.latestPurchase.purchaseDate}
              </Text>

              {productPurchases[0]?.comparison?.warning && (
                <View style={styles.warningBox}>
                  <Text style={styles.warningBoxText}>⚠️ {productPurchases[0].comparison.warningMessage}</Text>
                </View>
              )}
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyCardText}>{strings.noPurchaseHistory}</Text>
            </View>
          )}

          {/* Supplier Mappings */}
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionHeading}>{strings.supplierCodeMapping}</Text>
            <Pressable
              style={styles.addMappingButton}
              onPress={async () => {
                await loadPickers();
                setMappingModal(true);
              }}
            >
              <Text style={styles.addMappingButtonText}>+ {strings.addMapping}</Text>
            </Pressable>
          </View>

          {productDetail.supplierMappings.length === 0 ? (
            <Text style={styles.emptySubText}>{strings.noMappings}</Text>
          ) : (
            productDetail.supplierMappings.map((mapping) => (
              <View key={mapping.id} style={styles.mappingCard}>
                <Text style={styles.mappingCode}>{mapping.supplierProductCode}</Text>
                <Text style={styles.mappingName}>{mapping.supplierProductName}</Text>
              </View>
            ))
          )}

          {/* Purchase History */}
          <Text style={[styles.sectionHeading, { marginTop: 24 }]}>{strings.purchaseHistory}</Text>
          {productPurchases.length === 0 ? (
            <Text style={styles.emptySubText}>{strings.noPurchaseHistory}</Text>
          ) : (
            productPurchases.map((purchase) => (
              <View key={purchase.id} style={styles.purchaseCard}>
                <View style={styles.purchaseCardTop}>
                  <Text style={styles.purchaseDate}>{purchase.purchaseDate}</Text>
                  <Text style={styles.purchaseSupplier}>{purchase.supplierName}</Text>
                </View>
                <View style={styles.purchaseCardBottom}>
                  <Text style={styles.purchaseQty}>{purchase.quantity} {purchase.unit ?? ''}</Text>
                  <Text style={styles.purchasePrice}>{purchase.unitPrice} {purchase.currency}</Text>
                </View>
                {purchase.currency !== 'TRY' && (
                  <Text style={styles.purchaseTrySub}>TRY: {purchase.unitPriceTry} (Toplam: {purchase.totalPriceTry} TL)</Text>
                )}
                {purchase.invoiceNumber && (
                  <Text style={styles.purchaseInvoice}>Fatura: {purchase.invoiceNumber}</Text>
                )}
              </View>
            ))
          )}
        </ScrollView>
      )}

      {/* Screen 3: Supplier Detail */}
      {screen === 'supplierDetail' && supplierDetail && (
        <ScrollView style={styles.detailContainer} contentContainerStyle={{ paddingBottom: 120 }}>
          <View style={styles.detailHeader}>
            <Pressable style={styles.backButton} onPress={() => setScreen('list')}>
              <Text style={styles.backButtonText}>‹ {strings.back}</Text>
            </Pressable>
            <View style={styles.actionButtonsRow}>
              <Pressable
                style={styles.smallButton}
                onPress={() => {
                  setFormName(supplierDetail.name);
                  setFormCode(supplierDetail.taxNumber ?? '');
                  setFormNotes(supplierDetail.notes ?? '');
                  setEditEntityModal(true);
                }}
              >
                <Text style={styles.smallButtonText}>{strings.editSupplier}</Text>
              </Pressable>
              <Pressable style={[styles.smallButton, styles.archiveSmallButton]} onPress={confirmArchive}>
                <Text style={[styles.smallButtonText, styles.archiveSmallButtonText]}>{strings.archive}</Text>
              </Pressable>
            </View>
          </View>

          <Text style={styles.detailTitle}>{supplierDetail.name}</Text>
          <Text style={styles.detailMeta}>{supplierDetail.taxNumber ?? strings.noTaxNumber}</Text>
          {supplierDetail.notes && <Text style={styles.detailNotes}>{supplierDetail.notes}</Text>}

          {/* Supplier's Mapped Products */}
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionHeading}>{strings.supplierCodeMapping}</Text>
            <Pressable
              style={styles.addMappingButton}
              onPress={async () => {
                await loadPickers();
                setMappingModal(true);
              }}
            >
              <Text style={styles.addMappingButtonText}>+ {strings.addMapping}</Text>
            </Pressable>
          </View>

          {supplierDetail.mappedProducts.length === 0 ? (
            <Text style={styles.emptySubText}>{strings.noMappings}</Text>
          ) : (
            supplierDetail.mappedProducts.map((mapping) => (
              <View key={mapping.id} style={styles.mappingCard}>
                <Text style={styles.mappingCode}>{mapping.supplierProductCode}</Text>
                <Text style={styles.mappingName}>{mapping.supplierProductName}</Text>
              </View>
            ))
          )}

          {/* Purchases from Supplier */}
          <Text style={[styles.sectionHeading, { marginTop: 24 }]}>{strings.purchaseHistory}</Text>
          {supplierPurchases.length === 0 ? (
            <Text style={styles.emptySubText}>{strings.noPurchaseHistory}</Text>
          ) : (
            supplierPurchases.map((purchase) => (
              <View key={purchase.id} style={styles.purchaseCard}>
                <View style={styles.purchaseCardTop}>
                  <Text style={styles.purchaseDate}>{purchase.purchaseDate}</Text>
                  <Text style={styles.purchaseSupplier}>{purchase.productName}</Text>
                </View>
                <View style={styles.purchaseCardBottom}>
                  <Text style={styles.purchaseQty}>{purchase.quantity} {purchase.unit ?? ''}</Text>
                  <Text style={styles.purchasePrice}>{purchase.unitPrice} {purchase.currency}</Text>
                </View>
                {purchase.currency !== 'TRY' && (
                  <Text style={styles.purchaseTrySub}>Toplam: {purchase.totalPriceTry} TL (Kur: {purchase.exchangeRate})</Text>
                )}
              </View>
            ))
          )}
        </ScrollView>
      )}

      {/* Screen 4: Invoice Detail & Review (Phase 3 & Phase 4) */}
      {screen === 'invoiceDetail' && invoiceDetail && (
        <ScrollView style={styles.detailContainer} contentContainerStyle={{ paddingBottom: 140 }}>
          <View style={styles.detailHeader}>
            <Pressable style={styles.backButton} onPress={() => setScreen('list')}>
              <Text style={styles.backButtonText}>‹ {strings.back}</Text>
            </Pressable>
            <View style={styles.actionButtonsRow}>
              {invoiceDetail.status !== 'confirmed' && (
                <Pressable
                  style={[styles.smallButton, styles.reparseSmallButton]}
                  onPress={() => void handleReparse()}
                  disabled={loading}
                >
                  <Text style={[styles.smallButtonText, styles.reparseSmallButtonText]}>
                    🔄 {loading ? strings.reparsing : strings.reparse}
                  </Text>
                </Pressable>
              )}
              <Pressable style={[styles.smallButton, styles.archiveSmallButton]} onPress={confirmArchive}>
                <Text style={[styles.smallButtonText, styles.archiveSmallButtonText]}>{strings.archive}</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.invoiceHeaderCard}>
            <View style={styles.cardHeader}>
              <Text style={styles.detailTitle}>
                {invoiceDetail.invoiceNumber ? `Fatura #${invoiceDetail.invoiceNumber}` : strings.invoiceReviewTitle}
              </Text>
              <View style={[styles.statusBadge, invoiceDetail.status === 'confirmed' ? styles.statusConfirmed : styles.statusNeedsReview]}>
                <Text style={[styles.statusBadgeText, invoiceDetail.status === 'confirmed' ? styles.statusConfirmedText : styles.statusNeedsReviewText]}>
                  {invoiceDetail.status === 'confirmed' ? strings.invoiceStatusConfirmed : strings.invoiceStatusNeedsReview}
                </Text>
              </View>
            </View>
            <Text style={styles.detailMeta}>
              Tedarikçi: {invoiceDetail.supplierName ?? 'Bilinmeyen Tedarikçi'} • {invoiceDetail.invoiceDate ?? invoiceDetail.createdAt.slice(0, 10)}
            </Text>
            {invoiceDetail.pdfReference && (
              <Text style={styles.pdfRefText}>Dosya: {invoiceDetail.pdfReference.split('/').pop()}</Text>
            )}

            {invoiceDetail.parserType && (
              <View style={styles.parserInfoRow}>
                <View style={styles.parserPill}>
                  <Text style={styles.parserPillText}>
                    {strings.parserType}: {invoiceDetail.parserType === 'gib_e_arsiv' ? strings.gibEArsivParserName : invoiceDetail.parserType === 'generic_table' ? strings.genericParserName : invoiceDetail.parserType}
                  </Text>
                </View>
                {invoiceDetail.confidence !== undefined && invoiceDetail.confidence !== null && (
                  <View style={[styles.confidencePill, invoiceDetail.confidence >= 0.8 ? styles.confidenceHigh : styles.confidenceMedium]}>
                    <Text style={[styles.confidencePillText, invoiceDetail.confidence >= 0.8 ? styles.confidenceHighText : styles.confidenceMediumText]}>
                      %{Math.round(invoiceDetail.confidence * 100)} {strings.confidence}
                    </Text>
                  </View>
                )}
              </View>
            )}

            {invoiceDetail.warnings && invoiceDetail.warnings.length > 0 && (
              <View style={styles.invoiceWarningsContainer}>
                {invoiceDetail.warnings.map((w, i) => (
                  <Text key={i} style={styles.warningMessageText}>⚠️ {w}</Text>
                ))}
              </View>
            )}
          </View>

          {/* Line Items Section */}
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionHeading}>{strings.invoiceItems} ({invoiceDetail.items.length})</Text>
            {invoiceDetail.status !== 'confirmed' && (
              <Pressable style={styles.addMappingButton} onPress={() => setAddItemModal(true)}>
                <Text style={styles.addMappingButtonText}>+ {strings.addItem}</Text>
              </Pressable>
            )}
          </View>

          {invoiceDetail.items.length === 0 ? (
            <Text style={styles.emptySubText}>Faturada henüz kalem bulunmuyor.</Text>
          ) : (
            invoiceDetail.items.map((item, idx) => {
              const isItemComplete = Boolean(
                item.rawProductName?.trim() && item.quantity && Number(item.quantity) > 0 && item.unitPrice && Number(item.unitPrice) >= 0 && item.currency
              );

              return (
                <View key={item.id} style={styles.reviewItemCard}>
                  <View style={styles.reviewItemHeader}>
                    <View style={styles.itemHeaderLeft}>
                      <Text style={styles.reviewItemNumber}>#{idx + 1}</Text>
                      {item.confidence !== undefined && item.confidence !== null && (
                        <View style={[styles.itemConfidenceBadge, item.confidence >= 0.8 ? styles.itemConfidenceHigh : styles.itemConfidenceMed]}>
                          <Text style={[styles.itemConfidenceText, item.confidence >= 0.8 ? styles.itemConfidenceHighText : styles.itemConfidenceMedText]}>
                            %{Math.round(item.confidence * 100)}
                          </Text>
                        </View>
                      )}
                      {item.canonicalProductId && (
                        <View style={styles.mappedProductBadge}>
                          <Text style={styles.mappedProductBadgeText}>✓ {strings.matchedProduct}</Text>
                        </View>
                      )}
                    </View>
                    <View style={[styles.itemStatusBadge, isItemComplete ? styles.itemCompleteBadge : styles.itemIncompleteBadge]}>
                      <Text style={[styles.itemStatusBadgeText, isItemComplete ? styles.itemCompleteText : styles.itemIncompleteText]}>
                        {isItemComplete ? strings.itemComplete : strings.itemIncomplete}
                      </Text>
                    </View>
                  </View>

                  {item.warnings && item.warnings.length > 0 && (
                    <View style={styles.itemWarningsBox}>
                      {item.warnings.map((w, wi) => (
                        <Text key={wi} style={styles.itemWarningText}>⚠️ {w}</Text>
                      ))}
                    </View>
                  )}

                  {/* Editable Inputs for Review Item */}
                  <Text style={styles.itemFieldLabel}>{strings.rawProductName}</Text>
                  <TextInput
                    value={item.rawProductName ?? ''}
                    onChangeText={(text) => void handleUpdateItem(item.id, { rawProductName: text })}
                    editable={invoiceDetail.status !== 'confirmed'}
                    style={styles.reviewInput}
                    placeholder="Ürün adı"
                  />

                  <View style={styles.rowInputs}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemFieldLabel}>{strings.quantity}</Text>
                      <TextInput
                        value={item.quantity ?? ''}
                        onChangeText={(text) => void handleUpdateItem(item.id, { quantity: text })}
                        editable={invoiceDetail.status !== 'confirmed'}
                        keyboardType="numeric"
                        style={styles.reviewInput}
                        placeholder="Miktar"
                      />
                    </View>
                    <View style={{ width: 90 }}>
                      <Text style={styles.itemFieldLabel}>Birim</Text>
                      <TextInput
                        value={item.unit ?? ''}
                        onChangeText={(text) => void handleUpdateItem(item.id, { unit: text })}
                        editable={invoiceDetail.status !== 'confirmed'}
                        style={styles.reviewInput}
                        placeholder="adet"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemFieldLabel}>{strings.unitPrice}</Text>
                      <TextInput
                        value={item.unitPrice ?? ''}
                        onChangeText={(text) => void handleUpdateItem(item.id, { unitPrice: text })}
                        editable={invoiceDetail.status !== 'confirmed'}
                        keyboardType="numeric"
                        style={styles.reviewInput}
                        placeholder="0.00"
                      />
                    </View>
                  </View>

                  {invoiceDetail.status !== 'confirmed' && (
                    <Pressable style={styles.deleteItemButton} onPress={() => void handleDeleteItem(item.id)}>
                      <Text style={styles.deleteItemButtonText}>{strings.deleteItem}</Text>
                    </Pressable>
                  )}
                </View>
              );
            })
          )}

          {/* Confirm Invoice Button */}
          {invoiceDetail.status !== 'confirmed' && (
            <Pressable style={[styles.confirmInvoiceButton, styles.confirmButtonSticky]} onPress={() => void handleConfirmInvoice()}>
              <Text style={styles.confirmInvoiceButtonText}>✓ {strings.confirmInvoice}</Text>
            </Pressable>
          )}
        </ScrollView>
      )}

      {/* Floating Action Button for Product/Supplier detail */}
      {(screen === 'productDetail' || screen === 'supplierDetail') && (
        <Pressable style={styles.addButton} onPress={() => void openNewPurchase()}>
          <Text style={styles.addButtonText}>+ {strings.addPurchase}</Text>
        </Pressable>
      )}

      {/* Modal: Create Entity (Product/Supplier) */}
      <Modal transparent animationType="slide" visible={createEntityModal} onRequestClose={() => setCreateEntityModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{section === 'products' ? strings.newProduct : strings.newSupplier}</Text>
            <TextInput value={formName} onChangeText={setFormName} placeholder={strings.namePlaceholder} style={styles.modalInput} autoFocus />
            <TextInput
              value={formCode}
              onChangeText={setFormCode}
              placeholder={section === 'products' ? strings.productCodeOptional : strings.taxNumberOptional}
              style={styles.modalInput}
            />
            {section === 'products' ? (
              <TextInput value={formAliases} onChangeText={setFormAliases} placeholder={strings.aliasesOptional} style={styles.modalInput} />
            ) : (
              <TextInput value={formNotes} onChangeText={setFormNotes} placeholder={strings.notesOptional} style={styles.modalInput} />
            )}
            <Pressable style={styles.saveButton} onPress={() => void saveEntity()}><Text style={styles.saveButtonText}>{strings.save}</Text></Pressable>
            <Pressable style={styles.cancelButton} onPress={() => setCreateEntityModal(false)}><Text>{strings.cancel}</Text></Pressable>
          </View>
        </View>
      </Modal>

      {/* Modal: Edit Entity */}
      <Modal transparent animationType="slide" visible={editEntityModal} onRequestClose={() => setEditEntityModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{screen === 'productDetail' ? strings.editProduct : strings.editSupplier}</Text>
            <TextInput value={formName} onChangeText={setFormName} placeholder={strings.namePlaceholder} style={styles.modalInput} />
            <TextInput
              value={formCode}
              onChangeText={setFormCode}
              placeholder={screen === 'productDetail' ? strings.productCodeOptional : strings.taxNumberOptional}
              style={styles.modalInput}
            />
            {screen === 'productDetail' ? (
              <TextInput value={formAliases} onChangeText={setFormAliases} placeholder={strings.aliasesOptional} style={styles.modalInput} />
            ) : (
              <TextInput value={formNotes} onChangeText={setFormNotes} placeholder={strings.notesOptional} style={styles.modalInput} />
            )}
            <Pressable style={styles.saveButton} onPress={() => void saveEntityEdit()}><Text style={styles.saveButtonText}>{strings.save}</Text></Pressable>
            <Pressable style={styles.cancelButton} onPress={() => setEditEntityModal(false)}><Text>{strings.cancel}</Text></Pressable>
          </View>
        </View>
      </Modal>

      {/* Modal: Upload Invoice (Phase 3 & Phase 4) */}
      <Modal transparent animationType="slide" visible={uploadInvoiceModal} onRequestClose={() => setUploadInvoiceModal(false)}>
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end' }}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{strings.uploadNewInvoiceTitle}</Text>

              {/* PDF Picker Button & Selected File Status */}
              <View style={styles.pdfPickerContainer}>
                <Pressable style={styles.pickPdfButton} onPress={handlePickPdf}>
                  <Text style={styles.pickPdfButtonText}>📁 {strings.selectPdfFile}</Text>
                </Pressable>
                {uploadFileName ? (
                  <View style={styles.selectedFileRow}>
                    <Text style={styles.selectedFileName} numberOfLines={1}>📄 {uploadFileName}</Text>
                    <Pressable
                      style={styles.removeFileButton}
                      onPress={() => {
                        setUploadFileName('');
                        setUploadFileBase64('');
                      }}
                    >
                      <Text style={styles.removeFileText}>✕ {strings.removeFile}</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>

              <Text style={styles.inputLabel}>Tedarikçi Seçin (İsteğe bağlı - PDF'ten otomatik tanınır)</Text>
              <View style={styles.pickerRow}>
                {availableSuppliers.map((s) => (
                  <Pressable
                    key={s.id}
                    style={[styles.pickerItem, uploadSupplierId === s.id && styles.pickerItemSelected]}
                    onPress={() => setUploadSupplierId(uploadSupplierId === s.id ? '' : s.id)}
                  >
                    <Text style={[styles.pickerItemText, uploadSupplierId === s.id && styles.pickerItemTextSelected]}>{s.name}</Text>
                  </Pressable>
                ))}
              </View>

              <TextInput
                value={uploadInvoiceNo}
                onChangeText={setUploadInvoiceNo}
                placeholder={strings.invoiceNumber}
                style={styles.modalInput}
              />
              <TextInput
                value={uploadInvoiceDate}
                onChangeText={setUploadInvoiceDate}
                placeholder={strings.purchaseDate}
                style={styles.modalInput}
              />

              <Text style={styles.inputLabel}>Para Birimi</Text>
              <View style={[styles.currencyToggleRow, { marginBottom: 16 }]}>
                {(['TRY', 'EUR', 'USD'] as Currency[]).map((cur) => (
                  <Pressable
                    key={cur}
                    style={[styles.currencyButton, uploadCurrency === cur && styles.currencyButtonActive]}
                    onPress={() => setUploadCurrency(cur)}
                  >
                    <Text style={[styles.currencyButtonText, uploadCurrency === cur && styles.currencyButtonTextActive]}>{cur}</Text>
                  </Pressable>
                ))}
              </View>

              {uploadFileBase64 ? (
                <Pressable style={styles.saveButton} onPress={() => void handleUploadInvoice(false)}>
                  <Text style={styles.saveButtonText}>Faturayı Yükle ve Ayrıştır</Text>
                </Pressable>
              ) : null}

              <View style={styles.demoButtonsContainer}>
                <Pressable style={styles.demoInvoiceButton} onPress={() => void handleUploadInvoice(true)}>
                  <Text style={styles.demoInvoiceButtonText}>{strings.demoEArsivOption}</Text>
                </Pressable>
              </View>

              <Pressable style={styles.cancelButton} onPress={() => setUploadInvoiceModal(false)}>
                <Text>{strings.cancel}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* Modal: New Purchase */}
      <Modal transparent animationType="slide" visible={purchaseModal} onRequestClose={() => setPurchaseModal(false)}>
        <View style={styles.modalBackdrop}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end' }}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{strings.newPurchaseTitle}</Text>

              <Text style={styles.inputLabel}>{strings.selectProduct}</Text>
              <View style={styles.pickerRow}>
                {availableProducts.map((p) => (
                  <Pressable
                    key={p.id}
                    style={[styles.pickerItem, purchaseProductId === p.id && styles.pickerItemSelected]}
                    onPress={() => setPurchaseProductId(p.id)}
                  >
                    <Text style={[styles.pickerItemText, purchaseProductId === p.id && styles.pickerItemTextSelected]}>{p.name}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.inputLabel}>{strings.selectSupplier}</Text>
              <View style={styles.pickerRow}>
                {availableSuppliers.map((s) => (
                  <Pressable
                    key={s.id}
                    style={[styles.pickerItem, purchaseSupplierId === s.id && styles.pickerItemSelected]}
                    onPress={() => setPurchaseSupplierId(s.id)}
                  >
                    <Text style={[styles.pickerItemText, purchaseSupplierId === s.id && styles.pickerItemTextSelected]}>{s.name}</Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.rowInputs}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>{strings.purchaseDate}</Text>
                  <TextInput value={purchaseDate} onChangeText={setPurchaseDate} style={styles.modalInput} placeholder="YYYY-AA-GG" />
                </View>
                <View style={{ width: 100 }}>
                  <Text style={styles.inputLabel}>{strings.quantity}</Text>
                  <TextInput value={purchaseQty} onChangeText={setPurchaseQty} keyboardType="numeric" style={styles.modalInput} />
                </View>
              </View>

              <Text style={styles.inputLabel}>{strings.unitPrice}</Text>
              <View style={styles.rowInputs}>
                <TextInput
                  value={purchasePrice}
                  onChangeText={setPurchasePrice}
                  placeholder="0.00"
                  keyboardType="numeric"
                  style={[styles.modalInput, { flex: 1 }]}
                />
                <View style={styles.currencyToggleRow}>
                  {(['TRY', 'EUR', 'USD'] as Currency[]).map((cur) => (
                    <Pressable
                      key={cur}
                      style={[styles.currencyButton, purchaseCurrency === cur && styles.currencyButtonActive]}
                      onPress={() => void handleCurrencyChange(cur)}
                    >
                      <Text style={[styles.currencyButtonText, purchaseCurrency === cur && styles.currencyButtonTextActive]}>{cur}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              {purchaseCurrency !== 'TRY' && (
                <View>
                  <Text style={styles.inputLabel}>{strings.exchangeRate}</Text>
                  <TextInput
                    value={purchaseExchangeRate}
                    onChangeText={setPurchaseExchangeRate}
                    keyboardType="numeric"
                    style={styles.modalInput}
                  />
                </View>
              )}

              <TextInput value={purchaseInvoiceNo} onChangeText={setPurchaseInvoiceNo} placeholder={strings.invoiceNumber} style={styles.modalInput} />
              <TextInput value={purchaseNotes} onChangeText={setPurchaseNotes} placeholder={strings.notesOptional} style={styles.modalInput} />

              <Pressable style={styles.saveButton} onPress={() => void savePurchase()}>
                <Text style={styles.saveButtonText}>{strings.save}</Text>
              </Pressable>
              <Pressable style={styles.cancelButton} onPress={() => setPurchaseModal(false)}>
                <Text>{strings.cancel}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* Modal: Map Supplier Product Code */}
      <Modal transparent animationType="slide" visible={mappingModal} onRequestClose={() => setMappingModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{strings.addMapping}</Text>
            <TextInput
              value={mapSupplierCode}
              onChangeText={setMapSupplierCode}
              placeholder={strings.supplierProductCode}
              style={styles.modalInput}
              autoFocus
            />
            <TextInput
              value={mapSupplierName}
              onChangeText={setMapSupplierName}
              placeholder={strings.supplierProductName}
              style={styles.modalInput}
            />
            <Pressable style={styles.saveButton} onPress={() => void saveSupplierProductMapping()}>
              <Text style={styles.saveButtonText}>{strings.save}</Text>
            </Pressable>
            <Pressable style={styles.cancelButton} onPress={() => setMappingModal(false)}>
              <Text>{strings.cancel}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Modal: Add Item to Invoice */}
      <Modal transparent animationType="slide" visible={addItemModal} onRequestClose={() => setAddItemModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Faturaya Kalem Ekle</Text>
            <TextInput value={newItemName} onChangeText={setNewItemName} placeholder="Ürün adı" style={styles.modalInput} autoFocus />
            <TextInput value={newItemCode} onChangeText={setNewItemCode} placeholder="Ürün kodu (isteğe bağlı)" style={styles.modalInput} />
            <View style={styles.rowInputs}>
              <TextInput value={newItemQty} onChangeText={setNewItemQty} placeholder="Miktar" keyboardType="numeric" style={[styles.modalInput, { flex: 1 }]} />
              <TextInput value={newItemUnit} onChangeText={setNewItemUnit} placeholder="Birim (adet)" style={[styles.modalInput, { width: 100 }]} />
              <TextInput value={newItemPrice} onChangeText={setNewItemPrice} placeholder="Birim Fiyat" keyboardType="numeric" style={[styles.modalInput, { flex: 1 }]} />
            </View>
            <View style={[styles.currencyToggleRow, { marginBottom: 14 }]}>
              {(['TRY', 'EUR', 'USD'] as Currency[]).map((cur) => (
                <Pressable
                  key={cur}
                  style={[styles.currencyButton, newItemCurrency === cur && styles.currencyButtonActive]}
                  onPress={() => setNewItemCurrency(cur)}
                >
                  <Text style={[styles.currencyButtonText, newItemCurrency === cur && styles.currencyButtonTextActive]}>{cur}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable style={styles.saveButton} onPress={() => void handleAddItemToInvoice()}>
              <Text style={styles.saveButtonText}>{strings.save}</Text>
            </Pressable>
            <Pressable style={styles.cancelButton} onPress={() => setAddItemModal(false)}>
              <Text>{strings.cancel}</Text>
            </Pressable>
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
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { color: '#173f36', fontWeight: '800', fontSize: 17, flex: 1 },
  cardArrow: { fontSize: 20, color: '#99a8a4', fontWeight: '700', marginLeft: 8 },
  cardMeta: { color: '#74807c', marginTop: 4 },
  addButton: { position: 'absolute', left: 20, right: 20, bottom: 18, backgroundColor: '#a14b2b', borderRadius: 16, padding: 17, alignItems: 'center' },
  addButtonText: { color: '#fff', fontWeight: '800', fontSize: 16 },

  // Status Badges
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  statusBadgeText: { fontSize: 12, fontWeight: '800' },
  statusNeedsReview: { backgroundColor: '#fef3c7' },
  statusNeedsReviewText: { color: '#92400e' },
  statusConfirmed: { backgroundColor: '#e6f4ea' },
  statusConfirmedText: { color: '#137333' },

  // Detail View Styles
  detailContainer: { flex: 1, paddingHorizontal: 20, paddingTop: 16 },
  detailHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  backButton: { paddingVertical: 8, paddingRight: 16 },
  backButtonText: { color: '#18594a', fontSize: 18, fontWeight: '800' },
  actionButtonsRow: { flexDirection: 'row', gap: 8 },
  smallButton: { backgroundColor: '#e4e1d5', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 8 },
  smallButtonText: { color: '#173f36', fontWeight: '700', fontSize: 13 },
  reparseSmallButton: { backgroundColor: '#e0f2fe' },
  reparseSmallButtonText: { color: '#0369a1' },
  archiveSmallButton: { backgroundColor: '#fbe8e8' },
  archiveSmallButtonText: { color: '#b91c1c' },
  detailTitle: { color: '#173f36', fontSize: 24, fontWeight: '900' },
  detailMeta: { color: '#687773', fontSize: 15, marginTop: 4 },
  detailNotes: { color: '#4b5552', fontSize: 14, marginTop: 8, backgroundColor: '#fff', padding: 10, borderRadius: 8 },
  aliasesBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  aliasBadge: { backgroundColor: '#e4e1d5', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  aliasBadgeText: { color: '#4b5552', fontSize: 12, fontWeight: '600' },

  highlightCard: { backgroundColor: '#fff', borderRadius: 16, padding: 18, marginTop: 18, borderWidth: 2, borderColor: '#18594a' },
  highlightHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  highlightEyebrow: { color: '#a14b2b', fontWeight: '800', fontSize: 12, textTransform: 'uppercase' },
  comparisonBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  comparisonBadgeUp: { backgroundColor: '#fbe8e8' },
  comparisonBadgeDown: { backgroundColor: '#e6f4ea' },
  comparisonBadgeNeutral: { backgroundColor: '#f1f3f4' },
  comparisonBadgeText: { fontWeight: '800', fontSize: 13 },
  comparisonTextUp: { color: '#c5221f' },
  comparisonTextDown: { color: '#137333' },
  comparisonTextNeutral: { color: '#5f6368' },
  highlightPrice: { fontSize: 32, fontWeight: '900', color: '#173f36', marginTop: 8 },
  highlightTryPrice: { fontSize: 16, fontWeight: '700', color: '#74807c', marginTop: 2 },
  highlightSub: { fontSize: 14, color: '#53645f', marginTop: 8 },
  warningBox: { backgroundColor: '#fef3c7', padding: 10, borderRadius: 8, marginTop: 10 },
  warningBoxText: { color: '#92400e', fontWeight: '700', fontSize: 13 },
  emptyCard: { backgroundColor: '#fff', padding: 20, borderRadius: 14, marginTop: 18, alignItems: 'center' },
  emptyCardText: { color: '#74807c', fontSize: 14 },

  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, marginBottom: 8 },
  sectionHeading: { fontSize: 18, fontWeight: '800', color: '#173f36' },
  addMappingButton: { backgroundColor: '#e4e1d5', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  addMappingButtonText: { color: '#173f36', fontWeight: '700', fontSize: 13 },
  emptySubText: { color: '#8b9693', fontStyle: 'italic', fontSize: 14, marginVertical: 6 },
  mappingCard: { backgroundColor: '#fff', padding: 12, borderRadius: 10, marginBottom: 8, borderWidth: 1, borderColor: '#e5e2d9' },
  mappingCode: { fontWeight: '800', color: '#18594a', fontSize: 14 },
  mappingName: { color: '#53645f', fontSize: 13, marginTop: 2 },

  purchaseCard: { backgroundColor: '#fff', padding: 14, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: '#e5e2d9' },
  purchaseCardTop: { flexDirection: 'row', justifyContent: 'space-between' },
  purchaseDate: { fontSize: 13, color: '#74807c', fontWeight: '600' },
  purchaseSupplier: { fontSize: 14, fontWeight: '700', color: '#173f36' },
  purchaseCardBottom: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  purchaseQty: { fontSize: 14, color: '#53645f' },
  purchasePrice: { fontSize: 16, fontWeight: '800', color: '#18594a' },
  purchaseTrySub: { fontSize: 12, color: '#8b9693', marginTop: 2 },
  purchaseInvoice: { fontSize: 11, color: '#a14b2b', marginTop: 4 },

  // Invoice Detail / Review
  invoiceHeaderCard: { backgroundColor: '#fff', borderRadius: 14, padding: 16, marginTop: 8, borderWidth: 1, borderColor: '#e5e2d9' },
  pdfRefText: { color: '#74807c', fontSize: 12, marginTop: 6, fontStyle: 'italic' },
  parserInfoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, alignItems: 'center' },
  parserPill: { backgroundColor: '#f1f5f9', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1' },
  parserPillText: { color: '#334155', fontSize: 12, fontWeight: '700' },
  confidencePill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  confidencePillText: { fontSize: 12, fontWeight: '800' },
  confidenceHigh: { backgroundColor: '#e6f4ea' },
  confidenceHighText: { color: '#137333' },
  confidenceMedium: { backgroundColor: '#fef3c7' },
  confidenceMediumText: { color: '#92400e' },
  invoiceWarningsContainer: { marginTop: 10, backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fef3c7', borderRadius: 8, padding: 8, gap: 4 },
  warningMessageText: { color: '#92400e', fontSize: 12, fontWeight: '600' },

  reviewItemCard: { backgroundColor: '#fff', borderRadius: 14, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: '#e5e2d9' },
  reviewItemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  itemHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reviewItemNumber: { fontSize: 15, fontWeight: '800', color: '#18594a' },
  itemConfidenceBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5 },
  itemConfidenceText: { fontSize: 11, fontWeight: '800' },
  itemConfidenceHigh: { backgroundColor: '#e6f4ea' },
  itemConfidenceHighText: { color: '#137333' },
  itemConfidenceMed: { backgroundColor: '#fef3c7' },
  itemConfidenceMedText: { color: '#92400e' },
  mappedProductBadge: { backgroundColor: '#e0f2fe', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5 },
  mappedProductBadgeText: { color: '#0369a1', fontSize: 11, fontWeight: '700' },
  itemStatusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  itemStatusBadgeText: { fontSize: 12, fontWeight: '700' },
  itemCompleteBadge: { backgroundColor: '#e6f4ea' },
  itemCompleteText: { color: '#137333' },
  itemIncompleteBadge: { backgroundColor: '#fef3c7' },
  itemIncompleteText: { color: '#92400e' },
  itemWarningsBox: { backgroundColor: '#fffbeb', padding: 8, borderRadius: 6, marginBottom: 8, gap: 2 },
  itemWarningText: { color: '#b45309', fontSize: 12, fontWeight: '600' },

  itemFieldLabel: { fontSize: 12, fontWeight: '700', color: '#74807c', marginBottom: 4 },
  reviewInput: { backgroundColor: '#f8f7f1', borderWidth: 1, borderColor: '#e4e1d5', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, marginBottom: 8 },
  deleteItemButton: { alignSelf: 'flex-end', paddingVertical: 4, paddingHorizontal: 8 },
  deleteItemButtonText: { color: '#c5221f', fontWeight: '700', fontSize: 13 },
  confirmInvoiceButton: { backgroundColor: '#18594a', borderRadius: 14, padding: 18, alignItems: 'center', marginTop: 20 },
  confirmInvoiceButtonText: { color: '#fff', fontWeight: '900', fontSize: 17 },
  confirmButtonSticky: { marginBottom: 40 },

  // Modal Styles
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(10,25,21,0.4)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#f8f7f1', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 38 },
  modalTitle: { color: '#173f36', fontSize: 24, fontWeight: '800', marginBottom: 16 },
  pdfPickerContainer: { marginBottom: 14 },
  pickPdfButton: { backgroundColor: '#18594a', padding: 14, borderRadius: 12, alignItems: 'center' },
  pickPdfButtonText: { color: '#ffffff', fontWeight: '800', fontSize: 15 },
  selectedFileRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#e4e1d5', padding: 10, borderRadius: 8, marginTop: 8 },
  selectedFileName: { color: '#173f36', fontWeight: '700', fontSize: 13, flex: 1 },
  removeFileButton: { paddingHorizontal: 8, paddingVertical: 4 },
  removeFileText: { color: '#b91c1c', fontWeight: '700', fontSize: 12 },
  modalInput: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#ddd9ce', borderRadius: 12, padding: 14, fontSize: 16, marginBottom: 12 },
  inputLabel: { fontSize: 13, fontWeight: '700', color: '#53645f', marginBottom: 6 },
  rowInputs: { flexDirection: 'row', gap: 10, marginBottom: 4 },
  currencyToggleRow: { flexDirection: 'row', backgroundColor: '#e4e1d5', borderRadius: 12, padding: 4, height: 50 },
  currencyButton: { paddingHorizontal: 12, justifyContent: 'center', borderRadius: 8 },
  currencyButtonActive: { backgroundColor: '#18594a' },
  currencyButtonText: { color: '#53645f', fontWeight: '700' },
  currencyButtonTextActive: { color: '#fff' },
  pickerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  pickerItem: { backgroundColor: '#e4e1d5', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  pickerItemSelected: { backgroundColor: '#18594a' },
  pickerItemText: { color: '#173f36', fontWeight: '700', fontSize: 13 },
  pickerItemTextSelected: { color: '#fff' },
  saveButton: { backgroundColor: '#18594a', borderRadius: 13, padding: 16, alignItems: 'center', marginTop: 8 },
  saveButtonText: { color: '#fff', fontWeight: '800' },
  demoButtonsContainer: { marginTop: 10, marginBottom: 12 },
  demoInvoiceButton: { backgroundColor: '#e4e1d5', borderRadius: 12, padding: 14, alignItems: 'center' },
  demoInvoiceButtonText: { color: '#173f36', fontWeight: '800', fontSize: 15 },
  cancelButton: { alignItems: 'center', padding: 14, marginTop: 4 }
});
