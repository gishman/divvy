import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  SafeAreaView,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import {
  computeReceiptTotals,
  computeSplit,
  toCents,
  centsToInput,
  formatCents,
} from '@divvy/shared';
import { API_URL, api, getStoredToken, setStoredToken } from './src/api';

const colors = {
  ink: '#17233C',
  muted: '#667085',
  coral: '#F26B5B',
  cream: '#FFF9F3',
  white: '#FFFFFF',
  border: '#E7E1DA',
  teal: '#2FA99A',
};

function moneyInput(value) {
  return centsToInput(Number(value) || 0);
}

function centsFromInput(value) {
  return toCents(String(value));
}

function Button({ children, onPress, secondary = false, disabled = false }) {
  return (
    <TouchableOpacity
      style={[styles.button, secondary && styles.buttonSecondary, disabled && styles.buttonDisabled]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
    >
      <Text style={[styles.buttonText, secondary && styles.buttonTextSecondary]}>{children}</Text>
    </TouchableOpacity>
  );
}

function Field({ label, value, onChangeText, keyboardType = 'default', secureTextEntry = false }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        secureTextEntry={secureTextEntry}
        style={styles.input}
        placeholderTextColor="#9AA0A6"
        autoCapitalize={label === 'Email' ? 'none' : 'sentences'}
      />
    </View>
  );
}

function Header({ step, title, onBack }) {
  return (
    <View style={styles.header}>
      {onBack ? (
        <TouchableOpacity onPress={onBack} style={styles.back}>
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>
      ) : <View style={styles.backPlaceholder} />}
      <View style={styles.headerTitleWrap}>
        <Text style={styles.step}>STEP {step} OF 4</Text>
        <Text style={styles.headerTitle}>{title}</Text>
      </View>
      <View style={styles.backPlaceholder} />
    </View>
  );
}

function AuthScreen({ onComplete }) {
  const [mode, setMode] = useState('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [verificationId, setVerificationId] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const requestCode = async () => {
    setLoading(true);
    setError('');
    try {
      const result = mode === 'register'
        ? await api.register({ name, email: email || undefined, phone: phone || undefined, channel: phone ? 'sms' : 'email' })
        : await api.login(identifier);
      setVerificationId(result.verificationId);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const verify = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.verify({ verificationId, code });
      if (result.token) {
        await setStoredToken(result.token);
        onComplete(result.user);
      } else if (result.choices) {
        setError('Multiple profiles share this contact. Profile selection is required.');
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <Header step={1} title={mode === 'register' ? 'Create account' : 'Sign in'} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.segment}>
          <TouchableOpacity style={[styles.segmentItem, mode === 'register' && styles.segmentActive]} onPress={() => setMode('register')}>
            <Text style={styles.segmentText}>Register</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.segmentItem, mode === 'login' && styles.segmentActive]} onPress={() => setMode('login')}>
            <Text style={styles.segmentText}>Sign in</Text>
          </TouchableOpacity>
        </View>
        {!verificationId ? (
          <>
            {mode === 'register' ? (
              <>
                <Field label="Name" value={name} onChangeText={setName} />
                <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" />
                <Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
              </>
            ) : (
              <Field label="Email or phone" value={identifier} onChangeText={setIdentifier} />
            )}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button onPress={requestCode} disabled={loading || (mode === 'register' ? !name : !identifier)}>
              {loading ? 'Sending…' : 'Send verification code'}
            </Button>
          </>
        ) : (
          <>
            <Field label="6-digit code" value={code} onChangeText={setCode} keyboardType="number-pad" />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button onPress={verify} disabled={loading || code.length !== 6}>
              {loading ? 'Verifying…' : 'Verify'}
            </Button>
            <Button secondary onPress={() => setVerificationId('')}>Use a different account</Button>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function ReceiptScreen({ receipt, setReceipt, onNext, onSignOut }) {
  const [scanning, setScanning] = useState(false);
  const [ocrError, setOcrError] = useState('');
  const totals = useMemo(() => computeReceiptTotals(receipt), [receipt]);

  const pickImage = async (camera) => {
    if (camera) {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Camera access needed', 'Enable camera access to scan a receipt.');
        return;
      }
    } else {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Photo access needed', 'Enable photo access to choose a receipt.');
        return;
      }
    }
    const result = camera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (result.canceled) return;
    setScanning(true);
    setOcrError('');
    try {
      const data = await api.ocr(result.assets[0]);
      const parsed = data.parsed || {};
      setReceipt((current) => ({
        ...current,
        title: parsed.title || parsed.merchant || current.title,
        merchant: parsed.merchant || current.merchant,
        receiptDate: parsed.receiptDate || current.receiptDate,
        items: parsed.items?.length ? parsed.items : current.items,
        adjustments: parsed.adjustments?.length ? parsed.adjustments : current.adjustments,
      }));
    } catch (e) {
      setOcrError(`${e.message} Retry or enter items manually.`);
    } finally {
      setScanning(false);
    }
  };

  const updateItem = (index, key, value) => {
    setReceipt((current) => {
      const items = [...current.items];
      items[index] = {
        ...items[index],
        [key]: key === 'priceCents' ? centsFromInput(value) : value,
      };
      return { ...current, items };
    });
  };

  const updateAdjustment = (index, value) => {
    setReceipt((current) => {
      const adjustments = [...current.adjustments];
      adjustments[index] = {
        ...adjustments[index],
        amountCents: centsFromInput(value),
      };
      return { ...current, adjustments };
    });
  };

  return (
    <SafeAreaView style={styles.screen}>
      <Header step={2} title="Review receipt" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.row}>
          <Button secondary onPress={() => pickImage(true)} disabled={scanning}>Camera</Button>
          <Button secondary onPress={() => pickImage(false)} disabled={scanning}>Gallery</Button>
        </View>
        {scanning ? <ActivityIndicator color={colors.coral} style={styles.loader} /> : null}
        {ocrError ? <Text style={styles.error}>{ocrError}</Text> : null}
        <Field label="Merchant" value={receipt.merchant || ''} onChangeText={(value) => setReceipt({ ...receipt, merchant: value })} />
        {receipt.items.map((item, index) => (
          <View key={item.id || index} style={styles.itemCard}>
            <TextInput
              value={item.description || ''}
              onChangeText={(value) => updateItem(index, 'description', value)}
              style={styles.itemName}
            />
            <TextInput
              value={moneyInput(item.priceCents)}
              onChangeText={(value) => updateItem(index, 'priceCents', value)}
              keyboardType="decimal-pad"
              style={styles.itemPrice}
            />
          </View>
        ))}
        <Button
          secondary
          onPress={() => setReceipt({
            ...receipt,
            items: [...receipt.items, { id: `item-${Date.now()}`, description: 'New item', quantity: 1, priceCents: 0 }],
          })}
        >
          Add item
        </Button>
        <Text style={styles.sectionTitle}>Adjustments</Text>
        {receipt.adjustments.map((adjustment, index) => (
          <View key={adjustment.id || `${adjustment.kind}-${index}`} style={styles.itemCard}>
            <Text style={styles.itemName}>{adjustment.kind}</Text>
            <TextInput
              value={moneyInput(adjustment.amountCents)}
              onChangeText={(value) => updateAdjustment(index, value)}
              keyboardType="decimal-pad"
              style={styles.itemPrice}
            />
          </View>
        ))}
        <Button
          secondary
          onPress={() => setReceipt({
            ...receipt,
            adjustments: [...receipt.adjustments, { id: `adjustment-${Date.now()}`, kind: 'misc', amountCents: 0 }],
          })}
        >
          Add adjustment
        </Button>
        <View style={styles.totalCard}>
          <View style={styles.totalRow}><Text>Subtotal</Text><Text>{formatCents(totals.subtotalCents)}</Text></View>
          <View style={styles.totalRow}><Text>Adjustments</Text><Text>{formatCents(totals.adjustmentsCents)}</Text></View>
          <View style={[styles.totalRow, styles.grandTotal]}><Text style={styles.grandText}>Total</Text><Text style={styles.grandText}>{formatCents(totals.totalCents)}</Text></View>
        </View>
        <Button onPress={onNext} disabled={!receipt.items.length}>Continue to parties</Button>
        <Button secondary onPress={onSignOut}>Sign out</Button>
      </ScrollView>
    </SafeAreaView>
  );
}

function PartiesScreen({ receipt, parties, setParties, allocations, setAllocations, onNext, onBack, divvyId }) {
  const [selectedItemId, setSelectedItemId] = useState(receipt.items[0]?.id || null);
  const partyIds = parties.map((party) => party.id);
  const split = useMemo(
    () => computeSplit({ ...receipt, parties, allocations }),
    [receipt, parties, allocations],
  );

  const toggleItemParty = (partyId) => {
    if (!selectedItemId) return;
    const existing = allocations.filter((a) =>
      a.itemId === selectedItemId && partyIds.includes(a.partyId),
    );
    const isAssigned = existing.some((a) => a.partyId === partyId);
    let next = allocations.filter((a) => !(a.itemId === selectedItemId && a.partyId === partyId));
    if (!isAssigned) next = [...next, { id: `a-${Date.now()}-${partyId}`, partyId, itemId: selectedItemId, mode: 'share', value: 1 }];
    setAllocations(next);
  };

  const addParty = async () => {
    const party = { id: `party-${Date.now()}`, name: `Party ${parties.length + 1}`, paidAt: null };
    setParties([...parties, party]);
    if (divvyId) {
      try {
        await api.divvys.addParty(divvyId, { name: party.name });
      } catch (error) {
        Alert.alert('Party could not be saved', error.message);
      }
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <Header step={3} title="Assign the split" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>Tap an item</Text>
        {receipt.items.map((item) => (
          <TouchableOpacity
            key={item.id}
            style={[styles.itemCard, selectedItemId === item.id && styles.itemSelected]}
            onPress={() => setSelectedItemId(item.id)}
          >
            <Text style={styles.itemName}>{item.description}</Text>
            <Text style={styles.itemPriceText}>{formatCents(item.priceCents)}</Text>
          </TouchableOpacity>
        ))}
        <Text style={styles.sectionTitle}>Tap parties to share selected item</Text>
        {parties.map((party) => {
          const assigned = allocations.some((a) => a.itemId === selectedItemId && a.partyId === party.id);
          return (
            <TouchableOpacity
              key={party.id}
              style={[styles.partyRow, assigned && styles.partyAssigned]}
              onPress={() => toggleItemParty(party.id)}
            >
              <View style={[styles.avatar, { backgroundColor: party.color || colors.coral }]}>
                <Text style={styles.avatarText}>{party.name.charAt(0).toUpper()}</Text>
              </View>
              <Text style={styles.partyName}>{party.name}</Text>
              <Text style={styles.partyTotal}>{formatCents(split.parties[party.id]?.totalCents || 0)}</Text>
            </TouchableOpacity>
          );
        })}
        <Button secondary onPress={addParty}>Add party</Button>
        <Text style={styles.helper}>
          {split.unassignedCents ? `${formatCents(split.unassignedCents)} remains unassigned` : 'All cents assigned'}
        </Text>
        <Button onPress={onNext} disabled={split.unassignedCents > 0}>Review summary</Button>
      </ScrollView>
    </SafeAreaView>
  );
}

function SummaryScreen({ receipt, parties, setParties, allocations, onBack, onSignOut, divvyId }) {
  const split = useMemo(
    () => computeSplit({ ...receipt, parties, allocations }),
    [receipt, parties, allocations],
  );

  const share = async () => {
    const lines = parties.map((party) =>
      `${party.name}: ${formatCents(split.parties[party.id]?.totalCents || 0)}`,
    );
    await Share.share({
      title: receipt.merchant || 'Divvy',
      message: `${receipt.merchant || 'Divvy'}\n${lines.join('\n')}`,
    });
  };

  const openLink = (url) => Linking.openURL(url).catch(() => Alert.alert('Unable to open link'));
  const togglePaid = async (party) => {
    const paid = !party.paidAt;
    setParties((current) => current.map((item) =>
      item.id === party.id ? { ...item, paidAt: paid ? new Date().toISOString() : null } : item,
    ));
    if (divvyId && party.apiId) {
      try {
        await api.divvys.setPaid(divvyId, party.apiId, paid);
      } catch (error) {
        Alert.alert('Payment status could not be saved', error.message);
      }
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <Header step={4} title="Split summary" onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryMerchant}>{receipt.merchant || 'Divvy'}</Text>
          <Text style={styles.summaryTotal}>{formatCents(split.totalCents)}</Text>
        </View>
        {parties.map((party) => (
          <TouchableOpacity
            key={party.id}
            style={styles.partyRow}
            onPress={() => togglePaid(party)}
          >
            <View style={[styles.avatar, { backgroundColor: party.color || colors.coral }]}>
              <Text style={styles.avatarText}>{party.name.charAt(0).toUpper()}</Text>
            </View>
            <Text style={styles.partyName}>{party.name}</Text>
            <Text style={[styles.partyTotal, party.paidAt && { color: colors.teal }]}>
              {party.paidAt ? 'Paid' : formatCents(split.parties[party.id]?.totalCents || 0)}
            </Text>
          </TouchableOpacity>
        ))}
        <Button onPress={share}>Share summary</Button>
        <View style={styles.row}>
          <Button secondary onPress={() => openLink('venmo://paycharge?txn=pay')}>Venmo</Button>
          <Button secondary onPress={() => openLink('https://cash.app/')}>Cash App</Button>
        </View>
        <Button secondary onPress={() => openLink('https://www.paypal.me/')}>PayPal.Me</Button>
        <Button secondary onPress={onSignOut}>Sign out</Button>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState(null);
  const [screen, setScreen] = useState(2);
  const [divvyId, setDivvyId] = useState(null);
  const [receipt, setReceipt] = useState({
    title: 'New divvy',
    merchant: '',
    receiptDate: '',
    items: [{ id: 'item-1', description: 'First item', quantity: 1, priceCents: 1500 }],
    adjustments: [{ id: 'adjustment-tax', kind: 'tax', amountCents: 125 }],
  });
  const [parties, setParties] = useState([
    { id: 'party-1', name: 'You', paidAt: null, color: colors.coral },
    { id: 'party-2', name: 'Party 2', paidAt: null, color: colors.teal },
  ]);
  const [allocations, setAllocations] = useState([]);

  useEffect(() => {
    (async () => {
      try {
        const token = await getStoredToken();
        if (token) {
          const result = await api.me();
          setUser(result.user);
        }
      } catch {
        await setStoredToken(null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const signOut = async () => {
    await setStoredToken(null);
    setUser(null);
  };

  const continueToParties = async () => {
    if (!API_URL) {
      setScreen(3);
      return;
    }
    try {
      const result = await api.divvys.create({ ...receipt, force: true });
      const divvy = result.divvy;
      setDivvyId(divvy.id);
      setReceipt({
        ...receipt,
        id: divvy.id,
        items: divvy.items,
        adjustments: divvy.adjustments,
      });
      setParties(divvy.parties.map((party, index) => ({
        ...party,
        id: party.id,
        apiId: party.id,
        name: party.name,
        paidAt: party.paidAt,
        color: index % 2 ? colors.teal : colors.coral,
      })));
      setAllocations(Array.isArray(divvy.allocations) ? divvy.allocations : []);
      setScreen(3);
    } catch (error) {
      Alert.alert('Could not create receipt', error.message);
    }
  };

  const continueToSummary = async () => {
    if (divvyId) {
      try {
        await api.divvys.updateReceipt(divvyId, receipt);
        await api.divvys.addAllocations(divvyId, allocations);
      } catch (error) {
        Alert.alert('Split could not be saved', error.message);
        return;
      }
    }
    setScreen(4);
  };

  if (loading) {
    return (
      <SafeAreaView style={[styles.screen, styles.center]}>
        <ActivityIndicator size="large" color={colors.coral} />
      </SafeAreaView>
    );
  }
  if (!user) return <AuthScreen onComplete={setUser} />;

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />
      {screen === 2 ? (
        <ReceiptScreen
          receipt={receipt}
          setReceipt={setReceipt}
          onNext={continueToParties}
          onSignOut={signOut}
        />
      ) : screen === 3 ? (
        <PartiesScreen
          divvyId={divvyId}
          receipt={receipt}
          parties={parties}
          setParties={setParties}
          allocations={allocations}
          setAllocations={setAllocations}
          onNext={continueToSummary}
          onBack={() => setScreen(2)}
        />
      ) : (
        <SummaryScreen
          divvyId={divvyId}
          receipt={receipt}
          parties={parties}
          setParties={setParties}
          allocations={allocations}
          onBack={() => setScreen(3)}
          onSignOut={signOut}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: { minHeight: 92, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: colors.border },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 34, color: colors.ink, lineHeight: 36 },
  backPlaceholder: { width: 44 },
  headerTitleWrap: { flex: 1, alignItems: 'center' },
  step: { color: colors.coral, fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  headerTitle: { color: colors.ink, fontSize: 20, fontWeight: '800', marginTop: 4 },
  content: { padding: 20, gap: 12, paddingBottom: 40 },
  field: { gap: 6 },
  label: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  input: { height: 52, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, paddingHorizontal: 14, color: colors.ink },
  button: { height: 52, borderRadius: 14, backgroundColor: colors.coral, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  buttonSecondary: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  buttonDisabled: { opacity: 0.55 },
  buttonText: { color: colors.white, fontSize: 16, fontWeight: '800' },
  buttonTextSecondary: { color: colors.ink },
  segment: { flexDirection: 'row', borderRadius: 14, backgroundColor: '#EEE9E2', padding: 4, marginBottom: 8 },
  segmentItem: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  segmentActive: { backgroundColor: colors.white },
  segmentText: { color: colors.ink, fontWeight: '700' },
  error: { color: '#B42318', backgroundColor: '#FEE4E2', borderRadius: 10, padding: 12, fontSize: 13 },
  row: { flexDirection: 'row', gap: 10 },
  rowWithFlex: { flexDirection: 'row' },
  loader: { marginVertical: 8 },
  itemCard: { minHeight: 58, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center' },
  itemSelected: { borderColor: colors.coral, borderWidth: 2 },
  itemName: { flex: 1, color: colors.ink, fontSize: 15, fontWeight: '600' },
  itemPrice: { width: 82, textAlign: 'right', color: colors.ink, fontSize: 15, fontWeight: '700' },
  itemPriceText: { color: colors.ink, fontWeight: '800' },
  sectionTitle: { color: colors.ink, fontSize: 16, fontWeight: '800', marginTop: 8 },
  totalCard: { borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 8 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between' },
  grandTotal: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10, marginTop: 2 },
  grandText: { color: colors.ink, fontWeight: '900', fontSize: 17 },
  partyRow: { height: 68, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center' },
  partyAssigned: { borderColor: colors.coral, borderWidth: 2 },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  avatarText: { color: colors.white, fontWeight: '900' },
  partyName: { flex: 1, color: colors.ink, fontWeight: '700' },
  partyTotal: { color: colors.ink, fontWeight: '900' },
  helper: { color: colors.muted, textAlign: 'center', marginVertical: 4 },
  summaryCard: { borderRadius: 18, backgroundColor: colors.ink, padding: 20, alignItems: 'center' },
  summaryMerchant: { color: '#C8D0DE', fontSize: 14 },
  summaryTotal: { color: colors.white, fontSize: 38, fontWeight: '900', marginTop: 4 },
});
