import React, { useEffect, useRef, useState } from 'react';
import {
  InteractionManager,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { styles } from './styles';
import CustomButton from '../../CustomButton';

const PIN_LENGTH = 6;

export default function PinModal({ visible, mode = 'unlock', onSubmit, onCancel, errorMessage = '', busy = false }) {
  const [value, setValue] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [step, setStep] = useState('primary');
  const inputRef = useRef(null);
  const isSetup = mode === 'setup' || mode === 'change';
  const focusTimeoutRef = useRef(null);
  const interactionTaskRef = useRef(null);

  function clearFocusSchedule() {
    if (focusTimeoutRef.current) {
      clearTimeout(focusTimeoutRef.current);
      focusTimeoutRef.current = null;
    }
    interactionTaskRef.current?.cancel?.();
    interactionTaskRef.current = null;
  }

  function focusInput() {
    if (!visible || busy) return;
    if (typeof inputRef.current?.focus === 'function') inputRef.current.focus();
  }

  function scheduleFocus() {
    clearFocusSchedule();
    if (!visible || busy) return;

    const requestFocus = () => {
      if (visible && !busy && typeof inputRef.current?.focus === 'function') inputRef.current.focus();
    };

    interactionTaskRef.current = InteractionManager?.runAfterInteractions
      ? InteractionManager.runAfterInteractions(requestFocus)
      : null;
    focusTimeoutRef.current = setTimeout(requestFocus, 180);
  }

  useEffect(() => {
    if (visible) {
      setValue('');
      setConfirmation('');
      setStep('primary');
    }
  }, [visible, mode]);

  useEffect(() => {
    if (!visible || busy) {
      clearFocusSchedule();
      if (typeof inputRef.current?.blur === 'function') inputRef.current.blur();
      Keyboard.dismiss();
      return undefined;
    }

    scheduleFocus();
    return clearFocusSchedule;
  }, [visible, busy, step]);

  function handleCancel() {
    clearFocusSchedule();
    if (typeof inputRef.current?.blur === 'function') inputRef.current.blur();
    Keyboard.dismiss();
    onCancel?.();
  }

  function updateValue(text) {
    const digits = text.replace(/\D/g, '').slice(0, PIN_LENGTH);
    setValue(digits);

    if (digits.length === PIN_LENGTH && !isSetup) {
      onSubmit(digits);
      setValue('');
    }

    // Setup/change usam duas etapas: o primeiro PIN fica somente em memória
    // para comparação, e o hook só persiste o verificador após a confirmação.
    if (digits.length === PIN_LENGTH && isSetup && step === 'primary') {
      setStep('confirmation');
      setConfirmation(digits);
      setValue('');
    }

    if (digits.length === PIN_LENGTH && isSetup && step === 'confirmation') {
      onSubmit(confirmation, digits);
      setValue('');
      setStep('primary');
      setConfirmation('');
    }
  }

  // Os círculos mostram apenas a quantidade de dígitos; o conteúdo permanece
  // oculto pelo TextInput com secureTextEntry.
  const displayedLength = value.length;
  const title = mode === 'setup' ? 'Crie seu PIN de compras' : mode === 'change' ? 'Altere seu PIN' : 'Digite seu PIN';
  const subtitle = mode === 'setup'
    ? step === 'primary' ? 'Escolha 6 dígitos para proteger suas compras.' : 'Confirme os 6 dígitos escolhidos.'
    : mode === 'change'
      ? step === 'primary' ? 'Escolha um novo PIN de 6 dígitos.' : 'Confirme seu novo PIN.'
      : 'Use o PIN do Plenna para continuar.';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleCancel}
      onShow={scheduleFocus}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.card}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>

            <View style={styles.pinEntry}>
              <TouchableOpacity
                style={styles.indicators}
                accessibilityRole="button"
                accessibilityLabel={`${displayedLength} de ${PIN_LENGTH} dígitos preenchidos`}
                accessibilityHint="Toque para exibir o teclado do PIN"
                onPress={focusInput}
                disabled={busy}
                activeOpacity={0.8}
              >
                {Array.from({ length: PIN_LENGTH }).map((_, index) => (
                  <Text key={index} style={styles.indicator}>{index < displayedLength ? '●' : '○'}</Text>
                ))}
              </TouchableOpacity>

              <TextInput
                ref={inputRef}
                value={value}
                onChangeText={updateValue}
                keyboardType="number-pad"
                maxLength={PIN_LENGTH}
                secureTextEntry
                showSoftInputOnFocus
                editable={!busy}
                style={styles.input}
                accessibilityLabel="Entrada numérica do PIN"
              />
            </View>

            <Text style={styles.error}>{errorMessage}</Text>

            <CustomButton title="Cancelar" variant="secondary" onPress={handleCancel} disabled={busy} style={styles.cancel} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
