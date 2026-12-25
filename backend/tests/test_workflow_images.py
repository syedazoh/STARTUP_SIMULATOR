"""Mock PNG generation; asserts shared jobs, authorization, revisions, Pollinations & Gemini fixed-origin adapters."""
import io,json
from uuid import uuid4
from PIL import Image
from fastapi import HTTPException
from tests.test_agent_workflow import client,setup
from app.services import workflow_images,jobs
from app.config import settings
from app.models.business_schemas import BusinessOut


def png():
    out=io.BytesIO();Image.new('RGB',(32,32),(80,40,100)).save(out,'PNG');return out.getvalue()

def jpeg():
    out=io.BytesIO();Image.new('RGB',(32,32),(80,40,100)).save(out,'JPEG');return out.getvalue()

def test_two_roles_use_same_generation_job_download_revision_and_failure_retry(client,monkeypatch):
    owner,other,bid,root=setup(client);monkeypatch.setattr(settings,'background_jobs_enabled',True);monkeypatch.setattr(settings,'image_provider','pollinations')
    calls=[];fail=[False]
    async def generate(prompt,parent_bytes=None,key=None):
        calls.append((prompt,bool(parent_bytes),key))
        if fail[0]:raise workflow_images.ImageRejected(422,'Injected fixture image failure')
        return png(),'pollinations:mock-flux'
    monkeypatch.setattr(workflow_images,'generate',generate)
    # Exercise the actual durable queue's worker/lease/handler path.
    async def work():return await jobs.run_once(client.app.state.db,client.app.state.agent_registry)
    for role in ['marketing','strategy']:
        body={'request_id':str(uuid4()),'brief':'Illustrate a fictional desk kit concept, purple and beige.'}
        path=root+f'/{role}/images';one=client.post(path,headers=owner,json=body);assert one.status_code==200,one.text
        assert client.post(path,headers=owner,json=body).json()['job_id']==one.json()['job_id']
        result=client.portal.call(work);assert result['status']=='succeeded',result;aid=result['result']['artifact_id']
        image_url=root+f'/{role}/artifacts/{aid}/image';image=client.get(image_url,headers=owner);assert image.status_code==200;assert image.content==png();assert image.headers['content-type']=='image/png'
        assert client.get(image_url,headers=other).status_code==403
        assert client.get(image_url+'?download=true',headers=owner).headers['content-disposition'].startswith('attachment')
        assert 'image_bytes' not in str(client.get(root+f'/{role}/conversation',headers=owner).json())
        revision=client.post(path,headers=owner,json={'request_id':str(uuid4()),'brief':'Change the background to warm beige.','parent_artifact_id':aid});assert revision.status_code==200,revision.text
        result=client.portal.call(work);assert result['status']=='succeeded';assert calls[-1][1] is True
        assert client.get(image_url,headers=owner).content==png(),'Original image must remain unchanged'
        foreign=client.post(root+'/finance/images',headers=owner,json={'request_id':str(uuid4()),'brief':'Revise the image.','parent_artifact_id':aid});assert foreign.status_code==404
    fail[0]=True;failed=client.post(root+'/operations/images',headers=owner,json={'request_id':str(uuid4()),'brief':'Illustrate a delivery checklist.'}).json();result=client.portal.call(work);assert result['status']=='failed'
    fail[0]=False;retry=client.post(f'/api/businesses/{bid}/jobs/{failed["job_id"]}/retry',headers=owner);assert retry.status_code==200,retry.text
    recovered=client.portal.call(work);assert recovered['status']=='succeeded';assert recovered['job_id']==failed['job_id']
    assert client.post(root+'/finance/images',headers=owner,json={'request_id':str(uuid4()),'brief':'Draw a sales chart.'}).status_code==422

def test_recovered_image_job_never_regenerates_an_uncertain_provider_request(client,monkeypatch):
    owner,other,bid,root=setup(client);monkeypatch.setattr(settings,'background_jobs_enabled',True);monkeypatch.setattr(settings,'image_provider','pollinations')
    calls=[]
    async def uncertain(*args,**kwargs):
        calls.append(1);raise jobs.Uncertain('Injected unknown provider outcome')
    monkeypatch.setattr(workflow_images,'generate',uncertain)
    queued=client.post(root+'/finance/images',headers=owner,json={'request_id':str(uuid4()),'brief':'Illustrate a fictional budget decision.'}).json()
    async def work():return await jobs.run_once(client.app.state.db,client.app.state.agent_registry)
    result=client.portal.call(work);assert result['status']=='reconciliation_required';assert len(calls)==1
    response=client.post(f'/api/businesses/{bid}/jobs/{queued["job_id"]}/retry',headers=owner);assert response.status_code==409
    assert len(calls)==1


def test_fixed_origin_pollinations_adapter_normalizes_jpeg_to_png_and_classifies_errors(monkeypatch):
    import asyncio,httpx,pytest
    monkeypatch.setattr(settings,'image_provider','pollinations')
    monkeypatch.setattr(settings,'pollinations_image_model','flux')
    original=httpx.AsyncClient
    requests=[];response_code=[200]
    def handler(request):
        requests.append(request)
        assert request.url.host=='image.pollinations.ai'
        assert request.url.path.startswith('/prompt/')
        if response_code[0]!=200:return httpx.Response(response_code[0],text='upstream error')
        return httpx.Response(200,content=jpeg(),headers={'content-type':'image/jpeg'})
    monkeypatch.setattr(httpx,'AsyncClient',lambda **kwargs:original(transport=httpx.MockTransport(handler),**kwargs))
    async def check():
        content,provider=await workflow_images.generate('Minimalist desk kit',key='stable-fixture-key')
        assert content[:8]==b'\x89PNG\r\n\x1a\n'
        assert provider=='pollinations:flux'
        response_code[0]=429
        with pytest.raises(workflow_images.ImageRejected):await workflow_images.generate('Concept',key='stable-fixture-key')
        response_code[0]=503
        with pytest.raises(jobs.Uncertain):await workflow_images.generate('Concept',key='stable-fixture-key')
    asyncio.run(check())


def test_fixed_origin_gemini_image_adapter_validates_response_and_classifies_provider_errors(monkeypatch):
    import asyncio,base64,httpx
    monkeypatch.setattr(settings,'image_provider','gemini')
    monkeypatch.setattr(settings,'gemini_api_key','fixture-private-value')
    monkeypatch.setattr(settings,'gemini_image_model','gemini-2.5-flash-image')
    original=httpx.AsyncClient
    requests=[];response_code=[200]
    def handler(request):
        requests.append(request)
        assert request.url.host=='generativelanguage.googleapis.com'
        assert request.headers['x-goog-api-key']=='fixture-private-value'
        assert request.url.path=='/v1beta/models/gemini-2.5-flash-image:generateContent'
        if response_code[0]!=200:return httpx.Response(response_code[0],json={'error':'Untrusted diagnostics must not reach UI'})
        return httpx.Response(200,json={'candidates':[{'content':{'parts':[{'inlineData':{'mimeType':'image/png','data':base64.b64encode(png()).decode()}}]}}]})
    monkeypatch.setattr(httpx,'AsyncClient',lambda **kwargs:original(transport=httpx.MockTransport(handler),**kwargs))
    async def check():
        content,provider=await workflow_images.generate('Fictional concept',key='stable-fixture-key');assert content==png();assert provider=='gemini:gemini-2.5-flash-image'
        await workflow_images.generate('Warm beige revision',parent_bytes=png(),key='stable-fixture-key')
        rev_body=json.loads(requests[-1].content.decode());assert len(rev_body['contents'][0]['parts'])==2;assert rev_body['contents'][0]['parts'][1]['inlineData']['mimeType']=='image/png'
        import pytest
        response_code[0]=429
        with pytest.raises(workflow_images.ImageRejected):await workflow_images.generate('Concept',key='stable-fixture-key')
        response_code[0]=503
        with pytest.raises(jobs.Uncertain):await workflow_images.generate('Concept',key='stable-fixture-key')
    asyncio.run(check())
