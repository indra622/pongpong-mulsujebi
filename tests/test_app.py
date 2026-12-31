import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('ranking', ROOT / 'mini-app/app.py')
ranking = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ranking)


class RankingTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        env = patch.dict(os.environ, DATA_DIR=directory.name)
        env.start()
        self.addCleanup(env.stop)
        self.client = ranking.app.test_client()

    def submit(self, distance=66, skips=4, nick='돌', user='A'):
        return self.client.post('/api/score', headers={'X-User': user}, json={
            'nickname': nick, 'distance': distance, 'skips': skips,
        })

    def test_read_only_and_contract(self):
        response = self.client.get('/api/ranking')
        self.assertEqual(response.headers['X-Ranking-Read-Only'], '1')
        self.assertEqual(response.json, dict(me=None, player_count=0, rankings=[]))
        self.assertEqual(self.submit(user='').status_code, 400)
        self.assertEqual(self.client.get('/api/load').json, dict(player_count=0, rankings=[]))

    def test_invalid_scores_leave_no_rows(self):
        for d, n in [(0, 4), (-2, 4), (66, 0), (66, 1), (66, 421),
                     (4201, 360), (1000, 4), (20, 300), (False, 4),
                     (66, True), (66.1, 4), (66, 4.1), ('66', 4), (66, None)]:
            with self.subTest(distance=d, skips=n):
                self.assertEqual(self.submit(d, n).status_code, 400)
        self.assertEqual(self.client.get('/api/load').json['player_count'], 0)

    def test_nickname_and_rename(self):
        self.assertEqual(self.submit(nick='😀'*17).status_code, 400)
        self.assertEqual(self.submit(nick='\u200b\u202e').status_code, 400)
        first = self.submit(101, 4, nick='😀'*16+'\u200b').json
        self.assertEqual(first['me']['nickname'], '😀'*16)
        renamed = self.submit(nick='  돌 ').json
        self.assertFalse(renamed['updated'])
        self.assertEqual(renamed['me'], dict(nickname='돌', rank=1, distance=101, skips=4))

    def test_existing_rows_are_preserved(self):
        self.client.get('/api/load')
        conn = ranking._connect()
        try:
            conn.execute("INSERT INTO rankings VALUES ('old','예전',9000,700,'2025-01-01','old')")
        finally:
            conn.close()
        self.submit()
        self.submit(66, 5, user='B')
        self.assertEqual(self.submit(100, 5, user='old').json['me']['distance'], 9000)
        entries = self.client.get('/api/load').json['rankings']
        self.assertEqual([e['distance'] for e in entries], [9000, 66, 66])
        self.assertEqual(entries[1]['skips'], 5)
        self.assertEqual(set(entries[0]), {'nickname','rank','distance','skips','date'})

    def test_year_of_real_game_scores(self):
        script = """
          import {launch,advance,today} from './tests/game.mjs'
          const rows=[]
          for(let i=1;i<=365;i++){
            for(const offset of [0,60,125,null]){
              const g=launch(offset==null?0:1,today(Date.UTC(2026,0,i)))
              if(offset==null)advance(g,100000)
              else while(!g.end)advance(g,g.f.at+offset,true)
              rows.push([Math.floor(g.d),g.count])
            }
          }
          console.log(JSON.stringify(rows))
        """
        rows = json.loads(subprocess.check_output(
            ['node', '--input-type=module', '-e', script], cwd=ROOT))
        self.assertEqual(len(rows), 1460)
        for d, n in rows:
            self.assertTrue(ranking._plausible(d, n), (d, n))
            self.assertEqual(ranking._parse_distance(d), d)
            self.assertEqual(ranking._parse_skips(n), n)
        for d, n in [max(rows), max(rows, key=lambda r:r[1]), (101, 4), (66, 4), (32, 2)]:
            self.assertEqual(self.submit(d, n).status_code, 200)


if __name__ == '__main__':
    unittest.main()
