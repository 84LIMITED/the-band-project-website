# AWS Setup Instructions for The Band Project Website

This guide walks you through setting up all AWS services required for the website. Configure these in AWS Amplify's environment variables section.

## 📋 Prerequisites

- AWS Account
- AWS CLI installed (optional, for testing)
- Access to AWS Console

---

## 1️⃣ DynamoDB Tables

### Shows Table

The live table is `the-band-project-shows`. Partition key: `id` (string). No sort key. The site does not query an index. `lib/aws.ts` lists shows with a paginated `Scan`, and `getShowById` uses `GetItem`. Upcoming vs past is `date` compared with today in America/New_York. `isUpcoming` is still stored on new items, and readers ignore it.

Add, list, remove, seed, and export shows with the CLI in the README section **Managing Shows**. Do not edit the site code to add a show.

`SHOWS_TABLE` is required in production (`the-band-project-shows`). When it is unset, local dev reads `content/shows.json` and does not log an error. If the table read throws, the site logs `shows: DynamoDB read failed` with the full error name and message and serves that JSON snapshot.

Before each write or delete, the CLI reads the partition key with `DescribeTable` and uses that attribute name. Today that name is `id`.

### Shows read access for `TBP-SSR-Compute-Role`

Mike attaches this policy himself. Do not apply it from the repo.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "dynamodb:Scan",
        "dynamodb:GetItem",
        "dynamodb:Query"
      ],
      "Resource": "arn:aws:dynamodb:us-east-1:739275455482:table/the-band-project-shows"
    }
  ]
}
```

### Messages Table

1. **Create Table**
   - **Table name**: `the-band-project-messages`
   - **Partition key**: `id` (String)
   - **Table settings**: Use default settings
   - Click **Create table**

2. **No GSI needed** for messages table

---

## 2️⃣ AWS SES (Simple Email Service)

### Step 1: Verify Your Domain

1. **Navigate to SES Console**
   - Go to AWS Console → SES → Verified identities

2. **Create Identity**
   - Click **Create identity**
   - Select **Domain**
   - Enter your domain: `thebandproject.com`
   - Click **Create identity**

3. **Add DNS Records**
   - SES will provide DNS records (CNAME records)
   - Add these to your domain's DNS settings (Route 53 or your DNS provider)
   - Wait for verification (can take up to 72 hours)

### Step 2: Verify Email Address (Alternative)

If you prefer to verify just an email address:

1. **Create Identity**
   - Click **Create identity**
   - Select **Email address**
   - Enter: `book@thebandproject.live`
   - Click **Create identity**

2. **Check Email**
   - Check the inbox for verification email
   - Click the verification link

### Step 3: Request Production Access (If Needed)

- By default, SES is in "Sandbox" mode (can only send to verified emails)
- To send to any email, request production access:
  - Go to **Account dashboard**
  - Click **Request production access**
  - Fill out the form and submit

### Step 4: Get Out of Sandbox (Optional)

If you need to send to unverified emails:
1. Go to **Account dashboard**
2. Click **Request production access**
3. Fill out the use case form
4. Wait for approval (usually 24-48 hours)

---

## 3️⃣ IAM Role for AWS Amplify

### Create IAM Role

1. **Navigate to IAM Console**
   - Go to AWS Console → IAM → Roles → Create role

2. **Select Trusted Entity**
   - Select **AWS service**
   - Choose **Amplify** (or **Lambda** if using Lambda functions)

3. **Attach Policies**
   - Click **Create policy**
   - Switch to **JSON** tab
   - Paste the following policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "dynamodb:PutItem",
        "dynamodb:Query",
        "dynamodb:GetItem",
        "dynamodb:Scan"
      ],
      "Resource": [
        "arn:aws:dynamodb:*:*:table/the-band-project-shows",
        "arn:aws:dynamodb:*:*:table/the-band-project-shows/index/*",
        "arn:aws:dynamodb:*:*:table/the-band-project-messages"
      ]
    },
    {
      "Effect": "Allow",
      "Action": [
        "dynamodb:GetItem",
        "dynamodb:PutItem",
        "dynamodb:UpdateItem"
      ],
      "Resource": "arn:aws:dynamodb:us-east-1:<ACCOUNT_ID>:table/band-project-subscribers"
    },
    {
      "Effect": "Allow",
      "Action": [
        "ses:SendEmail",
        "ses:SendRawEmail"
      ],
      "Resource": "*"
    }
  ]
}
```

4. **Name the Policy**
   - Name: `TheBandProjectWebsitePolicy`
   - Click **Create policy**

5. **Attach to Role**
   - Go back to role creation
   - Search for and select `TheBandProjectWebsitePolicy`
   - Name the role: `TheBandProjectWebsiteRole`
   - Click **Create role**

---

## 4️⃣ AWS Amplify Environment Variables

### Configure in Amplify Console

1. **Navigate to Amplify App**
   - Go to AWS Amplify Console → Your App → Environment variables

2. **Add Environment Variables**

Add these variables:

| Variable Name | Value | Description |
|---------------|-------|-------------|
| `NEXT_PUBLIC_BASE_URL` | `https://thebandproject.live` | Your website URL (confirmation and unsubscribe links) |
| `AMPLIFY_REGION` | `us-east-1` | AWS region (change if different) |
| `SHOWS_TABLE` | `the-band-project-shows` | Required in production. Unset locally; the site reads `content/shows.json` |
| `MESSAGES_TABLE` | `the-band-project-messages` | DynamoDB messages table name |
| `CONTACT_EMAIL` | `book@thebandproject.live` | Contact form and newsletter reply-to |
| `SUBSCRIBERS_TABLE` | `band-project-subscribers` | Fan list table. Omit locally; the site uses `.data/subscribers.json` |
| `NEWSLETTER_FROM_EMAIL` | `news@thebandproject.live` | Verified SES From address. Omit locally; confirmation links print in the terminal |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | `0x4AAAAAAFjD5OJhw9mKaFKK` | Public Turnstile site key. The form uses this same value if the variable is unset |
| `TURNSTILE_SECRET_KEY` | *(from the Turnstile dashboard)* | Secret key. Never commit it. Required in production once `SUBSCRIBERS_TABLE` is set |

The Amplify compute role does not need `dynamodb:Scan` on the subscribers table. The send script runs on your machine with your own AWS credentials. Replace `<ACCOUNT_ID>` in the policy above.

3. **Attach IAM Role**
   - Go to **App settings** → **General**
   - Under **Service role**, select `TheBandProjectWebsiteRole`
   - Save changes

---

## 5️⃣ Route 53 DNS (If Using Custom Domain)

### Configure DNS

1. **Navigate to Route 53**
   - Go to AWS Console → Route 53 → Hosted zones

2. **Create Hosted Zone** (if not exists)
   - Click **Create hosted zone**
   - Domain name: `thebandproject.com`
   - Click **Create**

3. **Get Amplify Domain**
   - In Amplify Console → App settings → Domain management
   - Copy the CloudFront distribution domain

4. **Create DNS Records**
   - In Route 53, create an **A record** (or **CNAME**):
     - **Name**: `@` (or leave blank for root domain)
     - **Type**: `A` (or `CNAME` if using subdomain)
     - **Alias**: Yes
     - **Alias target**: Select your Amplify app
     - Click **Create**

5. **Wait for Propagation**
   - DNS changes can take 24-48 hours to propagate

---

## 6️⃣ Testing Your Setup

### Test DynamoDB

1. **Add a test show** via AWS Console:
   - Go to DynamoDB → Tables → `the-band-project-shows`
   - Click **Explore table items** → **Create item**
   - Add sample show data

2. **Verify API endpoint**:
   - Visit: `https://your-domain.com/api/shows`
   - Should return JSON with shows

### Test Contact Form

1. **Submit test form** on `/contact` page
2. **Check DynamoDB**:
   - Go to `the-band-project-messages` table
   - Should see new message item
3. **Check email inbox**:
   - Should receive email at `CONTACT_EMAIL`

### Test SES

1. **Send test email** via AWS Console:
   - Go to SES → Verified identities
   - Select your email/domain
   - Click **Send test email**
   - Verify email is received

---

## Fan email newsletter

The list is double opt-in. A signup writes a `pending` row and emails a confirmation link. Show reminders go only to `active` rows. Unsubscribe is one click and does not require another confirmation.

### Domain and SES

1. In SES (us-east-1), verify the domain `thebandproject.live` and the address `news@thebandproject.live`.
2. Turn on Easy DKIM and publish the three CNAME records SES gives you.
3. Set a custom MAIL FROM domain, such as `mail.thebandproject.live`, and publish the MX and SPF records SES shows.
4. Publish a DMARC record for the domain. Start with `p=none` while you watch reports, then tighten it.
5. Request production access if the account is still in the SES sandbox. Sandbox mode only delivers to verified addresses.
6. Leave `POSTAL_ADDRESS` in `lib/newsletter-config.ts` as a real street address before the first send. The send script exits while it still contains `TODO`.

### Deploy the table, events, and alarms

From the repo, in us-east-1:

```bash
sam build --template-file infra/newsletter/template.yaml
sam deploy --guided --template-file infra/newsletter/template.yaml --stack-name band-project-newsletter --region us-east-1
```

That stack creates:

- DynamoDB table `band-project-subscribers` (on-demand, point-in-time recovery, TTL on `expiresAt`)
- SES configuration set `band-project-newsletter`
- SNS topic `band-project-ses-events` and a Lambda that sets `bounced` (permanent bounces only) or `complained`
- CloudWatch alarms on `Reputation.BounceRate` (3%) and `Reputation.ComplaintRate` (0.1%), each notifying SNS topic `band-project-newsletter-alerts`

After deploy, confirm the email subscription sent to `book@thebandproject.live`. The alarm topic does nothing until that confirmation is clicked.

To check the bounce path, send a newsletter test to `bounce@simulator.amazonses.com` after the configuration set is live, then confirm that address is `bounced` in the table. Do this only after the stack exists.

### Turnstile

Create a Cloudflare Turnstile widget for `thebandproject.live` and add `localhost` if you want the widget to run in local development. Put the site key in `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and the secret in `TURNSTILE_SECRET_KEY` in Amplify, then redeploy so the public key is inlined at build time. The secret stays server-side.

If `SUBSCRIBERS_TABLE` is set and the secret is missing, signup verification fails closed and nothing is stored. Locally, with the table unset and no secret, the API uses Cloudflare's always-pass test secret so curl can exercise the route.

### Console and CLI

| Task | Console | CLI |
|------|---------|-----|
| See who is subscribed | DynamoDB → `band-project-subscribers` → Explore items | `aws dynamodb scan --table-name band-project-subscribers` |
| Unsubscribe one person | Edit the item and set `status` to `unsubscribed` | `aws dynamodb update-item --table-name band-project-subscribers --key '{"email":{"S":"fan@example.com"}}' --update-expression "SET #s = :s" --expression-attribute-names '{"#s":"status"}' --expression-attribute-values '{":s":{"S":"unsubscribed"}}'` |
| See a bounce or complaint | DynamoDB item `status` is `bounced` or `complained` | Same scan, filter on `status` |
| Confirm the alarm email | SNS → `band-project-newsletter-alerts` → subscriptions | Confirm the message AWS emails to `book@thebandproject.live` |
| Send an issue | Not from the console. Use the local script | `npm run newsletter:preview`, then `npm run newsletter:test -- --test you@example.com`, then `npm run newsletter:send -- --dry-run`, then `npm run newsletter:send` |

Sending is documented step by step in the README under "Sending a Newsletter".

---

## 7️⃣ Troubleshooting

### DynamoDB Issues

**Error: "ResourceNotFoundException"**
- Verify table names match exactly
- Check AMPLIFY_REGION is correct
- Ensure IAM role has DynamoDB permissions

**Error: "AccessDeniedException"**
- Check IAM role is attached to Amplify
- Verify policy includes DynamoDB actions
- Ensure resource ARNs are correct

### SES Issues

**Error: "MessageRejected"**
- Verify email/domain is verified in SES
- Check if account is in sandbox mode
- Ensure IAM role has SES permissions

**Email not received**
- Check spam folder
- Verify SES is out of sandbox (if sending to unverified emails)
- Check CloudWatch logs for errors

### General Issues

**Environment variables not working**
- Ensure variables are set in Amplify Console
- Redeploy app after adding variables
- Check variable names match exactly (case-sensitive)

**API routes returning 500**
- Check CloudWatch logs in Amplify
- Verify AWS credentials are configured
- Test IAM permissions

---

## 8️⃣ Cost Estimation

### Free Tier (First 12 Months)

- **DynamoDB**: 25 GB storage, 25 read/write units
- **SES**: 62,000 emails/month (if verified)
- **Amplify**: 1,000 build minutes/month
- **Route 53**: $0.50/hosted zone/month

### Estimated Monthly Cost (After Free Tier)

- **DynamoDB**: ~$1-5 (depending on usage)
- **SES**: $0.10 per 1,000 emails
- **Amplify**: ~$15-30 (depending on builds)
- **Route 53**: $0.50/hosted zone
- **Total**: ~$20-40/month (low traffic)

---

## 9️⃣ Next Steps

1. ✅ Set up all AWS services above
2. ✅ Configure environment variables in Amplify
3. ✅ Test locally first (see README.md)
4. ✅ Deploy to Amplify
5. ✅ Test production endpoints
6. ✅ Monitor CloudWatch logs
7. ✅ Set up CloudWatch alarms (optional)

---

## 📞 Support

If you encounter issues:
1. Check CloudWatch logs in Amplify Console
2. Verify IAM permissions
3. Test AWS services individually via AWS Console
4. Review error messages in browser console (F12)
