import sys, json, os, tempfile


def diarize(audio_path, lines):
    """Best-effort local speaker clustering from Whisper utterance segments."""
    try:
        from resemblyzer import VoiceEncoder, preprocess_wav
        import numpy as np
        from sklearn.cluster import AgglomerativeClustering
        wav = preprocess_wav(audio_path)
        encoder = VoiceEncoder()
        embeddings, indices = [], []
        for i, line in enumerate(lines):
            start, end = float(line['start']), float(line['end'])
            if end - start < 1.0:
                continue
            a, b = max(0, int(start * 16000)), min(len(wav), int(end * 16000))
            segment = wav[a:b]
            if len(segment) < 16000:
                continue
            emb = encoder.embed_utterance(segment)
            embeddings.append(emb)
            indices.append(i)
        if len(embeddings) < 2:
            return lines, ['Spreker 1'], 'Te weinig lange spraakfragmenten voor betrouwbare sprekerherkenning.'
        X = np.vstack(embeddings)
        # Conservative cosine-distance clustering; short clips may be merged incorrectly.
        model = AgglomerativeClustering(n_clusters=None, metric='cosine', linkage='average', distance_threshold=0.28)
        labels = model.fit_predict(X)
        unique = sorted(set(int(x) for x in labels))
        mapping = {old: f'Spreker {i+1}' for i, old in enumerate(unique)}
        for idx, label in zip(indices, labels):
            lines[idx]['speaker'] = mapping[int(label)]
            lines[idx]['character'] = mapping[int(label)]
        for i, line in enumerate(lines):
            if 'speaker' not in line or line['speaker'] in ('', 'Spreker (zelf toewijzen)'):
                # Assign a short utterance to the nearest temporal neighbour where possible.
                neighbours = [(abs(float(x['start'])-float(line['start'])), x.get('speaker')) for x in lines if x is not line and x.get('speaker','').startswith('Spreker ')]
                line['speaker'] = min(neighbours)[1] if neighbours else 'Spreker 1'
                line['character'] = line['speaker']
        return lines, list(mapping.values()), 'Lokale stemherkenning actief; controleer de toewijzingen, vooral bij korte zinnen.'
    except Exception as e:
        return lines, ['Spreker (zelf toewijzen)'], f'Sprekerherkenning niet beschikbaar: {str(e)[:180]}'


def main():
    if len(sys.argv) < 2:
        raise RuntimeError('Geen audiobestand ontvangen.')
    from faster_whisper import WhisperModel
    model_name = os.environ.get('WHISPER_MODEL', 'small')
    model = WhisperModel(model_name, device=os.environ.get('WHISPER_DEVICE', 'auto'), compute_type=os.environ.get('WHISPER_COMPUTE_TYPE', 'int8'))
    segments, info = model.transcribe(sys.argv[1], word_timestamps=True, vad_filter=True, beam_size=5)
    lines = []
    for seg in segments:
        text = (seg.text or '').strip()
        if text:
            lines.append({'start': round(float(seg.start), 3), 'end': round(float(seg.end), 3), 'text': text, 'speaker': '', 'character': '', 'audio': None})
    lines, speakers, note = diarize(sys.argv[1], lines)
    print(json.dumps({'language': info.language, 'lines': lines, 'speakers': speakers, 'engine': 'faster-whisper + lokale sprekerclustering', 'speakerNote': note}, ensure_ascii=False))


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        print(str(e), file=sys.stderr)
        sys.exit(1)
