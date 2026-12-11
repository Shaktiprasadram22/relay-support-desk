"""Generate explicitly fictional, reproducible portfolio fixtures. No external data."""
import json, datetime, pathlib
now = datetime.datetime(2026, 12, 11, 8, 0, tzinfo=datetime.timezone.utc)
def stamp(dt): return dt.isoformat().replace('+00:00', 'Z')
subjects = [
('Webhook deliveries failing after key rotation','Integrations','We rotated our API key this morning. Events are reaching the endpoint, but signature validation now fails. Could you help us check the signing-secret configuration?'),
('Unable to invite a new team member','Account','The invitation link says it has expired even when opened immediately. We tried sending a fresh invitation and using a different browser.'),
('Invoice includes a duplicate seat charge','Billing','Our latest invoice lists one more seat than our workspace has. Please help us understand the adjustment before we reconcile the invoice.'),
('Export stops at the end of the first page','Product','The CSV export contains only the first page of results. We need the complete filtered list for our weekly operations report.'),
('Dashboard takes longer to load on Monday','Technical','The dashboard has been loading slowly when our team starts work. The ticket list loads normally. We can share the steps to reproduce.'),
('Slack notifications arrive twice','Integrations','Every ticket update produces two Slack notifications. We have checked that only one workspace connection is active.'),
('Update the billing contact for our workspace','Billing','Please help us move billing notifications to our finance team. Our existing contact is changing roles next week.'),
('Saved filters disappear after signing out','Product','I saved a filter for our support queue, but it was missing after signing back in. Is there a way to make the view persistent?'),
('Two-factor recovery code not accepted','Account','My recovery code is not being accepted. I still have access to the account email and would like to follow the recovery process.'),
('Attachment preview is blank in Safari','Technical','PDF attachments download correctly, but the preview panel is blank in Safari. The same file previews normally in Chrome.'),
('Help connecting our staging environment','Integrations','We would like to test the integration in a separate environment before enabling it for the whole team. What is the recommended setup?'),
('Change the workspace timezone','Account','Our team spans several timezones. We would like due dates and reporting to use the workspace timezone consistently.'),
('Search results missing archived conversations','Product','A conversation appears when opened directly, but does not appear in search. We think it may have been archived by a teammate.'),
('Clarification on annual plan renewal','Billing','We are reviewing our subscription for next year and would like to confirm the renewal date and current seat count.'),
('API returns a rate-limit response during sync','Technical','Our nightly sync occasionally receives a 429 response. We would like to confirm how long to wait before retrying the request.'),
('Custom field not appearing in ticket form','Product','We added a custom field for account region, but it has not appeared in the create-ticket form for our agents.'),
('Email replies open a new conversation','Integrations','Replies to a customer email are opening new tickets instead of joining the original conversation. This started after we changed our forwarding address.'),
('Request a copy of last month’s invoice','Billing','Our finance team needs a copy of the previous invoice for its monthly reconciliation. We could not find it in the billing history.'),
('Access permissions for a temporary teammate','Account','A contractor is helping our support team this week. We want to give them read-only access without exposing account settings.'),
('Keyboard navigation skips the priority filter','Product','When navigating with Tab, the priority filter seems to be skipped. We rely on keyboard navigation throughout our workflow.'),
('Connection timeout when uploading a report','Technical','Uploading our weekly report sometimes times out on a slower connection. A retry usually succeeds, but we want to avoid duplicates.'),
('Sync customer records with our CRM','Integrations','We are setting up our CRM connection and would like to map the customer identifier to the correct workspace field.'),
('Ticket assignment changes are not visible','Product','A teammate assigned a ticket to me, but it still shows as unassigned until I refresh. Can you check the update behavior?'),
('Workspace name still shows the old brand','Account','We updated our workspace name yesterday. Some pages still show the previous name, while settings show the new one.')]
names = ['Jordan Lee','Elena Rossi','Noah Williams','Priya Patel','Oliver James','Sofia Martinez','Amir Hassan','Grace Park','Lucas Martin','Emma Wilson','Daniel Kim','Ava Thompson']
tickets=[]; replies=[]; activity=[]
for tid, count in [('northstar',48),('orbit',24)]:
 for i in range(count):
  subject,category,description = subjects[i%len(subjects)]
  created=now-datetime.timedelta(hours=i*3.3+0.3)
  status=['open','open','in_progress','waiting','open','resolved','in_progress','resolved'][i%8]
  priority=['urgent','high','normal','normal','high','low','normal','low'][i%8]
  name=names[i%len(names)]; ident=f'RL-{1048-i if tid=="northstar" else 2048-i}'
  if i>=24: subject=subject.replace('our','the') + ' · follow-up'
  ticket=dict(id=ident,tenantId=tid,title=subject,description=description,requesterName=name,requesterEmail=name.lower().replace(' ','.')+'@example.com',category=category,status=status,priority=priority,assigneeId=[None,'maya','alex','sam','maya',None,'alex','sam'][i%8],createdAt=stamp(created),updatedAt=stamp(created+datetime.timedelta(minutes=9)),dueAt=stamp(created+datetime.timedelta(hours=4 if priority=='urgent' else 48)),version=1)
  tickets.append(ticket)
  activity.append(dict(id=f'{tid}-{i}-created',tenantId=tid,ticketId=ident,actor=name,action='created this ticket',createdAt=stamp(created)))
  if i%3==0:
   replies.append(dict(id=f'{tid}-{i}-reply',tenantId=tid,ticketId=ident,author='Maya Chen',body='Thanks for the detailed context. I’m looking into this with our team and will follow up here with the next steps.',internal=False,createdAt=stamp(created+datetime.timedelta(minutes=9))))
   activity.append(dict(id=f'{tid}-{i}-replied',tenantId=tid,ticketId=ident,actor='Maya Chen',action='replied to the conversation',createdAt=stamp(created+datetime.timedelta(minutes=9))))
data=dict(generatedAt=stamp(now),tickets=tickets,replies=replies,activity=activity)
root=pathlib.Path(__file__).resolve().parents[1]
(root/'frontend/public/sample-data.json').write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')
