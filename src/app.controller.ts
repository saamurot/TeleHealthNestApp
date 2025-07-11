import { Body, Controller, Get, Post, Query, Res } from '@nestjs/common';
import { AppService } from './app.service';
import axios from 'axios';
import { Response } from 'express';

import * as pdf from 'html-pdf-node';

const HOTELBEDS_BASE_URL = "https://api.test.hotelbeds.com";
const HOTELBEDS_CLIENT_ID = "531c46fc346c6729b9e9094f65abef70";
const HOTELBEDS_CLIENT_SECRET = "1e83c000f3";
// const HOTELBEDS_CLIENT_ID = "e8519893a3aad3e0b659d7bfa14e049d";
// const HOTELBEDS_CLIENT_SECRET = "71871f2386";

//vonage
import { Auth } from '@vonage/auth';
// import { Vonage } from '@vonage/server-sdk';
const { Vonage } = require('@vonage/server-sdk');
import { MediaMode } from '@vonage/video';
import { Video } from '@vonage/video';
import * as OpenTok from 'opentok';
import { lastValueFrom } from 'rxjs';

// Replace with your actual API Key, Application ID, and the path to your private key file
// const apiKey = 'fdea1466';
const applicationId = 'c683ca6b-bb16-4b68-af2f-d8caedfd36e1';
const privateKeyPath = './private.key'; // Update this with the actual path

// const OpenTok = require('opentok');

// Replace with your actual Vonage Video API credentials
const apiKey = 'fdea1466';
const apiSecret = 'yRBYJH35uSjBPxF0';

import { v4 as uuidv4 } from 'uuid';

@Controller()
export class AppController {

  private opentok: OpenTok;

  constructor(private readonly appService: AppService) {
    this.opentok = new OpenTok(
      apiKey,
      apiSecret
    );
  }

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('/CreateVonageSession')
  async CreateVonageSession() {
    const credentials = new Auth({
      applicationId: applicationId,
      privateKey: privateKeyPath,
    });

    const vonage = new Vonage(credentials);
    try {
      const response = await vonage.video.createSession({
        mediaMode: MediaMode.ROUTED, // Or MediaMode.RELAYED
      });
      console.log('Vonage Session created successfully:');
      console.log('Session ID:', response);

      const options = {
        role: "moderator",
        expireTime: ((new Date().getTime() / 1000) + 7) * 24 * 60 * 60, // in one week
        data: "name=Johnny",
        initialLayoutClassList: ["focus"]
      }
      const token = vonage.video.generateClientToken(response.sessionId, options);
      return { sessionID: response.sessionId, token: token };
    } catch (error: any) {
      console.error('Error creating Vonage Session:', error);
      console.error(error);
    }
  }

  @Post('/startVonageArchive')
  async startVonageArchive(@Body() data) {
    console.log('Received sessionId:', data.sessionId);
    try {
      const credentials = new Auth({
        applicationId: applicationId,
        privateKey: privateKeyPath,
      });

      const vonage = new Vonage(credentials);
      return await vonage.video.startArchive(data.sessionId, {
        name: data.archiveName,
        outputMode: 'composed', // optional, but often needed
      });
    } catch (error) {
      console.error('Error starting archive:', error);
      throw new Error('Failed to start archive');
    }
  }

  @Get('/stopVonageArchive')
  async stopVonageArchive(@Query('archiveId') archiveId: any) {
    try {
      const credentials = new Auth({
        applicationId: applicationId,
        privateKey: privateKeyPath,
      });

      const vonage = new Vonage(credentials);
      await vonage.video.stopArchive(archiveId);
      return "Stopped";
    } catch (error) {
      console.error('Error starting archive:', error);
      throw new Error('Failed to start archive');
    }
  }

  @Get('/getVonageArchive')
  async getVonageArchive(@Query('archiveId') archiveId: any) {
    try {
      const credentials = new Auth({
        applicationId: applicationId,
        privateKey: privateKeyPath,
      });

      const vonage = new Vonage(credentials);
      return await vonage.video.getArchive(archiveId);
    } catch (error) {
      console.error('Error starting archive:', error);
      throw new Error('Failed to start archive');
    }
  }

  @Post('/downloadRecording')
  async downloadRecording(@Body() body: { archiveUrl: string }, @Res() res: Response) {
    const { archiveUrl } = body;

    try {
      const response = await axios.get(archiveUrl, { responseType: 'stream' });

      res.set({
        'Content-Type': response.headers['content-type'] || 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="archive.mp4"',
      });
      response.data.pipe(res);
    }
    catch (error) {
      console.error('Failed to download archive:', error);
      res.status(500).send('Failed to download archive');
    }
  }

  @Post('downloadPdf')
  async downloadPdf(@Body() body, @Res() res: Response) {
    const file = { content: body.html };
    const options = {
      format: 'A4',
      landscape: body?.type == 'l' ? true : false,
      printBackground: true,
      displayHeaderFooter: false,
      footerTemplate: `
        <div style="font-size: 12px; text-align: center; width: 100%; padding: 10px;">
          <span class="pageNumber"></span> of <span class="totalPages"></span>
        </div>
      `,
      headerTemplate: `<div></div>`, // Empty header if not needed
      margin: {
        top: '25px',
        bottom: '25px',
        right: '25px',
        left: '25px'
      }
    };

    try {
      const buffer = await pdf.generatePdf(file, options);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="example.pdf"');
      res.end(buffer);
    } catch (err) {
      console.error('PDF generation failed:', err);
      res.status(500).send('Failed to generate PDF');
    }
  }

  @Post('/createSquarePayment')
  async createSquarePayment(@Body() body) {

    try {
      const response = await axios.post(
        `${body.baseURL}`,
        {
          source_id: body.nonce,
          idempotency_key: uuidv4(),
          amount_money: {
            amount: body.amount, // in cents
            currency: 'AUD',
          },
          location_id: body.locationID,
        },
        {
          headers: {
            'Square-Version': '2023-05-17',
            Authorization: `Bearer ${body.accessToken}`,
            'Content-Type': 'application/json',
          },
        },
      );

      const payment = response.data.payment;
      return {
        success: true,
        paymentId: payment.id,
        status: payment.status,
      };
    } catch (err: any) {
      const errors = err.response?.data?.errors?.map((e: any) => e.detail).join(', ') ||
        err.message;
      return { success: false, error: errors };
    }

  }

}
