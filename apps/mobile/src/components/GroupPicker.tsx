// 그룹 검색해서 고르기 (#2, #3). 직접 입력은 없다.
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { searchGroups } from '../lib/search';
import { color, radius } from '../lib/theme';
import type { Group } from '../lib/types';

export function GroupPicker({ groups, value, onChange }: { groups: Group[]; value: Group | null; onChange: (g: Group | null) => void }) {
  const [q, setQ] = useState('');
  const query = q.trim();
  const found = useMemo(() => (query ? searchGroups(groups, query).slice(0, 8) : []), [groups, query]);

  if (value) {
    return (
      <Pressable accessibilityRole="button" style={st.picked} onPress={() => onChange(null)} accessibilityHint="눌러서 다시 고르기">
        <Text style={st.pickedText}>{value.name}</Text>
        <Text style={st.change}>바꾸기</Text>
      </Pressable>
    );
  }
  return (
    <View style={{ gap: 6 }}>
      <TextInput value={q} onChangeText={setQ} placeholder="그룹 이름을 검색하세요 (예: 야탑초, ㅇㅌㅊ)" style={st.input}
        returnKeyType="search" autoCorrect={false} accessibilityLabel="그룹 검색" placeholderTextColor={color.sub} />
      {found.map((g) => (
        <Pressable accessibilityRole="button" key={g.id} style={st.item} onPress={() => onChange(g)}>
          <Text style={st.itemText}>{g.name}</Text>
          {g.aliases.length ? <Text style={st.alias}>{g.aliases.join(', ')}</Text> : null}
        </Pressable>
      ))}
      {query && found.length === 0 ? <Text style={st.alias}>찾는 그룹이 없어요. 선생님께 그룹 이름을 확인해 주세요.</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  input: { minHeight: 52, borderWidth: 1, borderColor: color.line, borderRadius: radius.md, backgroundColor: '#fff', paddingHorizontal: 14, fontSize: 17, color: color.text },
  item: { minHeight: 52, borderRadius: radius.md, backgroundColor: '#fff', paddingHorizontal: 14, justifyContent: 'center', elevation: 1, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  itemText: { fontSize: 17, color: color.text },
  alias: { fontSize: 13, color: color.sub },
  picked: { minHeight: 56, borderRadius: radius.md, backgroundColor: color.greenSoft, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pickedText: { fontSize: 18, fontWeight: '700', color: color.green },
  change: { fontSize: 14, color: color.green },
});
