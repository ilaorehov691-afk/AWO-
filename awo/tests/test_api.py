"""Run from the root with: python -m unittest discover -s tests"""
import os
import tempfile
import unittest
import uuid
from fastapi.testclient import TestClient

folder = tempfile.TemporaryDirectory()
os.environ['DATABASE_URL'] = 'sqlite:///' + folder.name + '/test.db'
os.environ['AI_API_KEY'] = ''
from backend.main import app

class ApiTest(unittest.TestCase):
    def test_workflow(self):
        with TestClient(app) as c:
            headers = []
            for i in range(2):
                res = c.post('/api/register', json={'email':f'test{i}@example.test','name':'Test','password':'testpass123'})
                self.assertEqual(res.status_code, 200)
                headers.append({'Authorization':'Bearer '+res.json()['token']})
            mark = {'id':str(uuid.uuid4()),'category':'Лестница','status':'red','lat':55.74,'lon':37.86,'description':'Temporary test','photo':''}
            self.assertEqual(c.post('/api/marks',json=mark).status_code,401)
            for _ in range(2):
                self.assertEqual(c.post('/api/marks',json=mark,headers=headers[0]).status_code,200)
            self.assertEqual(len(c.get('/api/marks').json()),1)
            for kind in ('confirm','report'):
                self.assertEqual(c.post('/api/marks/'+mark['id']+'/'+kind,headers=headers[1]).status_code,200)
            self.assertEqual(c.get('/api/marks').json()[0]['confirmations'],1)
            self.assertEqual(c.put('/api/saved/place',json={'id':mark['id'],'data':{'title':'Test'}},headers=headers[0]).status_code,200)
            self.assertEqual(len(c.get('/api/profile',headers=headers[0]).json()['saved']),1)
            self.assertEqual(c.post('/api/chat',json={'message':'Test'},headers=headers[0]).status_code,503)
            self.assertEqual(c.get('/').status_code,200)
            self.assertEqual(c.get('/manifest.webmanifest').json()['display'],'standalone')
            self.assertEqual(c.get('/sw.js').status_code,200)
            self.assertEqual(c.post('/api/logout',headers=headers[0]).status_code,200)
            self.assertEqual(c.get('/api/profile',headers=headers[0]).status_code,401)
